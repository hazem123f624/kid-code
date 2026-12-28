import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { estimateTokens, outputBudget, saysSafe, TooBig } from "@/lib/ai";
import { applyEdits, extractHtml, parseEdits } from "@/lib/edits";
import { FAKE_GAME, fakeEdit } from "@/lib/fake";
import { stripComments } from "@/lib/comments";
import { changeRequest, CHANGE_PROMPT, NEW_GAME_PROMPT } from "@/lib/prompts";
import { TESTER } from "@/lib/playtest";
import { LIMITS } from "@/lib/protocol";
import { createRoom, joinRoom, readRoom, shareState } from "@/lib/rooms";
import { checkRequest, hasBadWords } from "@/lib/safety";
import { guardLoops, onlinePlayers, wrapGame } from "@/lib/sandbox";
import { findBase, matchStarter, STARTERS, wantsNewGame } from "@/lib/starters";

const starter = (id: string) => readFileSync(`public/starters/${id}.html`, "utf8");
const scripts = (html: string) => [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

describe("edits", () => {
  const code = "<html>\n  <b>one</b>\n  <b>two</b>\n</html>\n";
  const block = (a: string, b: string) => `<<<<<<< SEARCH\n${a}\n=======\n${b}\n>>>>>>> REPLACE`;

  it("applies one or more blocks", () => {
    const answer = block("  <b>one</b>", "  <b>$& 1</b>") + "\n" + block("  <b>two</b>", "  <b>2</b>");
    expect(applyEdits(code, parseEdits(answer))).toBe("<html>\n  <b>$& 1</b>\n  <b>2</b>\n</html>\n");
  });
  it("forgives different indentation", () => {
    expect(applyEdits(code, parseEdits(block("<b>two</b>", "<b>2</b>")))).toContain("<b>2</b>");
    expect(applyEdits(code, parseEdits(block("<b>one</b>\n<b>two</b>", "<i/>")))).toBe("<html>\n<i/>\n</html>\n");
  });
  it("can delete lines", () => {
    expect(applyEdits(code, parseEdits("<<<<<<< SEARCH\n  <b>one</b>\n=======\n>>>>>>> REPLACE"))).not.toContain("one");
  });
  it("gives up when a block does not fit", () => {
    expect(applyEdits(code, parseEdits(block("<b>three</b>", "x")))).toBeNull();
    expect(applyEdits(code, [])).toBeNull();
  });
  it("applies the fake change to every starter", () => {
    for (const { id } of STARTERS) {
      expect(applyEdits(starter(id), parseEdits(fakeEdit(starter(id))))).toContain("#ffd166 !important");
    }
  });
  it("finds a page inside chatter and fences", () => {
    expect(extractHtml("Sure!\n```html\n<!DOCTYPE html><html></html>\n```")).toBe("<!DOCTYPE html><html></html>\n");
    expect(extractHtml("<!doctype html><html><body>")).toBeNull();
    expect(extractHtml("no code")).toBeNull();
  });
});

describe("safety", () => {
  it("lets ordinary game ideas through", () => {
    for (const ok of ["build me a chess game", "shoot the space monsters", "a game about Sussex", "catch 100 stars"]) {
      expect(checkRequest(ok)).toEqual({ ok: true });
    }
  });
  it("blocks rude words, including simple disguises", () => {
    for (const bad of ["a porn game", "s3x game", "sh1t game"]) expect(hasBadWords(bad)).toBe(true);
  });
  it("protects personal details", () => {
    for (const bad of ["my number is 0100 123 4567", "email me at kid@example.com"]) {
      expect(checkRequest(bad)).toMatchObject({ ok: false, kind: "blocked" });
    }
  });
  it("points a struggling child to a grown-up", () => {
    expect(checkRequest("i want to kill myself")).toMatchObject({ ok: false, kind: "help" });
  });
  it("has nothing rude in the starters", () => {
    for (const { id } of STARTERS) expect(hasBadWords(starter(id))).toBe(false);
  });
});

describe("starters", () => {
  it("opens for plain requests only", () => {
    expect(matchStarter("Build me a chess game!")?.id).toBe("chess");
    expect(matchStarter("can i play tic-tac-toe please")?.id).toBe("tictactoe");
    expect(matchStarter("make a game of catch the stars")?.id).toBe("stars");
    expect(matchStarter("chess with cats")).toBeUndefined();
    expect(matchStarter("make it a snake")).toBeUndefined();
  });
  it("has one small file per starter that parses", () => {
    expect(readdirSync("public/starters").sort()).toEqual(STARTERS.map((s) => `${s.id}.html`).sort());
    for (const { id } of STARTERS) {
      // The AI sees the code without comments.
      expect(estimateTokens(stripComments(starter(id))), id).toBeLessThan(id === "chess3" ? 4700 : 4000);
      for (const script of scripts(starter(id))) expect(() => new Function(script), id).not.toThrow();
    }
  });
  it("leaves room for a new game after the longest request", () => {
    const messages = [
      { role: "system" as const, content: NEW_GAME_PROMPT },
      { role: "user" as const, content: "x".repeat(LIMITS.prompt) },
    ];
    expect(outputBudget(messages, "new")).toBeGreaterThan(4000);
  });
  it("sees a pasted heading as a new game", () => {
    expect(wantsNewGame("# Build a Complete 3D Soccer Game\n\nAct as a developer.")).toBe(true);
  });
  it("leaves room to change any starter on the free plan", () => {
    for (const { id } of STARTERS) {
      const messages = [
        { role: "system" as const, content: CHANGE_PROMPT },
        { role: "user" as const, content: changeRequest(starter(id), "x".repeat(LIMITS.prompt)) },
      ];
      expect(outputBudget(messages, "edit"), id).toBeGreaterThan(1200);
    }
    expect(() => outputBudget([{ role: "user", content: "x".repeat(30_000) }], "edit")).toThrow(TooBig);
  });
});

describe("safety model answers", () => {
  it("only lets a clear SAFE through", () => {
    for (const reply of ["SAFE", "safe.", "**Answer: SAFE**", "Answer: Safe\n"]) expect(saysSafe(reply), reply).toBe(true);
    for (const reply of ["UNSAFE", "**Answer: UNSAFE**", "", "not safe", "SAFE? No, UNSAFE", "safely refused"]) {
      expect(saysSafe(reply), reply).toBe(false);
    }
  });
});

describe("sandbox", () => {
  it("adds the unseen tester only when asked, and it is valid code", () => {
    expect(() => new Function(TESTER)).not.toThrow();
    expect(wrapGame("<p>hi</p>", null, TESTER)).toContain('type: "tested"');
    expect(wrapGame("<p>hi</p>")).not.toContain('type: "tested"');
  });
  const stuck = (code: string) => {
    let clock = 0;
    const tick = () => {
      if ((clock += 1) > 1000) throw new Error("stuck");
    };
    return () => new Function("__tick", guardLoops(code))(tick);
  };

  it("stops every kind of endless loop", () => {
    for (const code of ["while(true){}", "for(;;);", "do { } while (1)", "for(;;) for(;;) 1;", "a: while(1) continue a;"]) {
      expect(stuck(code), code).toThrow("stuck");
    }
  });
  it("does not change what code does", () => {
    const code = "let n=0; for(let i=0;i<3;i++) if(i) n+=i; else n+=10; return n;";
    expect(stuck(code)()).toBe(13);
  });
  it("puts the policy before any game code", () => {
    const page = wrapGame(FAKE_GAME);
    expect(page.indexOf("Content-Security-Policy")).toBeLessThan(page.indexOf("Pop the Bubble"));
    expect(page).toContain("default-src 'none'");
    expect(page.match(/<!doctype/gi)).toHaveLength(1);
    expect(wrapGame("<script>while(1){}</script>")).toContain("while(1){__tick();}");
  });
});

describe("chess rules", () => {
  type State = { board: string[]; turn: string; castle: string; ep: number; quiet: number };
  type Move = { from: number; to: number; promo?: string };
  const chess = new Function(
    scripts(starter("chess"))[0] + "return { newGame, legalMoves, play, inCheck, robotMove };",
  )() as {
    newGame(): State;
    legalMoves(s: State): Move[];
    play(s: State, m: Move): State;
    inCheck(s: State, color: string): boolean;
    robotMove(s: State): Move;
  };

  /** Counts every possible game to a given depth: the standard rules test. */
  const perft = (s: State, depth: number): number =>
    depth === 0 ? 1 : chess.legalMoves(s).reduce((n, m) => n + perft(chess.play(s, m), depth - 1), 0);

  const fromFen = (fen: string): State => {
    const [rows, turn, castle, ep] = fen.split(" ");
    const board = [...rows.replace(/\//g, "")].flatMap((c) => (/\d/.test(c) ? Array(Number(c)).fill("") : [c]));
    const epSquare = ep === "-" ? -1 : (8 - Number(ep[1])) * 8 + "abcdefgh".indexOf(ep[0]);
    return { board, turn, castle: castle === "-" ? "" : castle, ep: epSquare, quiet: 0 };
  };

  // Published counts: https://www.chessprogramming.org/Perft_Results
  it.each([
    ["start", "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -", [20, 400, 8902]],
    ["castling", "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -", [48, 2039, 97862]],
    ["en passant", "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -", [14, 191, 2812, 43238]],
    ["promotion", "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -", [6, 264, 9467]],
    ["mixed", "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ -", [44, 1486, 62379]],
  ])("counts moves correctly: %s", (_name, fen, counts) => {
    counts.forEach((expected, i) => expect(perft(fromFen(fen), i + 1)).toBe(expected));
  }, 60_000);

  it("sees checkmate", () => {
    const mated = fromFen("rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq -");
    expect(chess.inCheck(mated, "w")).toBe(true);
    expect(chess.legalMoves(mated)).toHaveLength(0);
  });
  it("has a robot that takes a win", () => {
    const state = fromFen("6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - -");
    const next = chess.play(state, chess.robotMove(state));
    expect(chess.inCheck(next, "b") && chess.legalMoves(next).length === 0).toBe(true);
  }, 30_000);
});

describe("comments", () => {
  const code = [
    "<!-- a page -->",
    "<script>",
    "// say hello",
    "  /* two",
    "     lines */",
    'const a = "//not a comment"; // trailing',
    "/* note */ const b = 2;",
    "",
    "const c = 3;",
    "</script>",
  ].join("\n");

  it("removes only whole comment lines", () => {
    expect(stripComments(code)).toBe(
      '<script>\nconst a = "//not a comment"; // trailing\n/* note */ const b = 2;\nconst c = 3;\n</script>\n',
    );
  });
  it("keeps every starter working without them", () => {
    for (const { id } of STARTERS) {
      for (const script of scripts(stripComments(starter(id)))) expect(() => new Function(script), id).not.toThrow();
    }
  });
  it("applies an edit copied from the code without comments", () => {
    const edit = "<<<<<<< SEARCH\n/* note */ const b = 2;\nconst c = 3;\n=======\nconst b = 5;\n>>>>>>> REPLACE";
    const out = applyEdits(code, parseEdits(edit))!;
    expect(out).toContain("const b = 5;\n</script>");
    expect(out).toContain("// say hello");
  });
  it("can turn all pawns into queens with one small edit", () => {
    const edit = '<<<<<<< SEARCH\n  "PPPPPPPP",\n=======\n  "QQQQQQQQ",\n>>>>>>> REPLACE';
    expect(applyEdits(starter("chess"), parseEdits(edit))).toContain('"QQQQQQQQ"');
  });
});

describe("wishes", () => {
  it("opens three player chess from a child's own words", () => {
    for (const ask of [
      "make me a 3 player chess game",
      "make a 3 player chess game with 3 sides pord and every thing",
      "three player chess please",
    ]) {
      expect(matchStarter(ask)?.id, ask).toBe("chess3");
    }
  });
  it("tells a new game from a change to this one", () => {
    for (const ask of ["make me a car racing game", "a new game about dinosaurs", "a game where I feed a dragon", "new game"]) {
      expect(wantsNewGame(ask), ask).toBe(true);
    }
    for (const ask of ["add a button to restart the game", "make the game faster", "make a game over screen", "make it a 2 player game"]) {
      expect(wantsNewGame(ask), ask).toBe(false);
    }
  });
  it("keeps the comments around changed lines", () => {
    const code = "// how fast\nconst speed = 1;\n// how big\nconst size = 2;\n// the color\nconst color = 3;\n";
    const edit = "<<<<<<< SEARCH\nconst speed = 1;\nconst size = 2;\nconst color = 3;\n=======\nconst speed = 9;\nconst size = 2;\nconst color = 3;\n>>>>>>> REPLACE";
    expect(applyEdits(code, parseEdits(edit))).toBe(
      "// how fast\nconst speed = 9;\n// how big\nconst size = 2;\n// the color\nconst color = 3;\n",
    );
  });
  it("builds on a ready-made game when the wish mentions one", () => {
    expect(findBase("chess where all the pawns are queens")?.id).toBe("chess");
    expect(findBase("3 player chess with dragons")?.id).toBe("chess3");
    expect(findBase("change the snake to a cat")?.id).toBe("snake");
    expect(findBase("change the maze walls to candy")?.id).toBe("maze");
    expect(findBase("turn all the pons in to queens")?.id).toBe("chess");
    // Anything else is a brand new game.
    for (const ask of ["a snake game with two cats", "a maze game with zombies", "catch the stars as a fish"]) {
      expect(findBase(ask), ask).toBeUndefined();
    }
  });
});

describe("three player chess", () => {
  type State = { board: string[]; turn: number; rights: string[]; out: boolean[]; quiet: number; over: boolean; news: string };
  type Move = { from: number; to: number };
  const game = new Function(
    scripts(starter("chess3"))[0] + "return { newGame, legalMoves, play, move, step, robotMove, reach, inCheck };",
  )() as {
    newGame(): State;
    legalMoves(s: State): Move[];
    play(s: State, m: Move): State;
    step(sq: number, df: number, dr: number): [number, number, number][];
    robotMove(s: State): Move;
    reach(s: State, from: number): number[];
    inCheck(s: State, team: number): boolean;
  };
  const at = (part: number, f: number, r: number) => part * 32 + r * 8 + f;
  const empty = (pieces: Record<number, string>, turn = 0): State => {
    const state = game.newGame();
    state.board = Array(96).fill("");
    for (const [sq, piece] of Object.entries(pieces)) state.board[Number(sq)] = piece;
    return { ...state, turn, rights: ["", "", ""] };
  };

  it("joins the three parts so every step can be walked back", () => {
    for (let sq = 0; sq < 96; sq++) {
      for (let df = -1; df <= 1; df++) {
        for (let dr = -1; dr <= 1; dr++) {
          if (!df && !dr) continue;
          for (const [to, df2, dr2] of game.step(sq, df, dr)) {
            expect(game.step(to, -df2, -dr2).map((x) => x[0]), `${sq} ${df} ${dr}`).toContain(sq);
          }
        }
      }
    }
  });
  it("starts with 48 pieces and the same 20 moves for everyone", () => {
    const state = game.newGame();
    expect(state.board.filter(Boolean)).toHaveLength(48);
    for (const turn of [0, 1, 2]) expect(game.legalMoves({ ...state, turn })).toHaveLength(20);
    for (const team of [0, 1, 2]) expect(game.inCheck(state, team)).toBe(false);
  });
  it("lets a rook cross into both neighbors", () => {
    const state = empty({ [at(0, 1, 0)]: "r0", [at(0, 6, 0)]: "r0" });
    expect(game.reach(state, at(0, 1, 0))).toContain(at(2, 6, 0));
    expect(game.reach(state, at(0, 6, 0))).toContain(at(1, 1, 0));
  });
  it("puts a checkmated team out of the game", () => {
    // Red's two rooks trap Blue's king on its home row.
    const state = empty({
      [at(0, 4, 0)]: "k0",
      [at(1, 0, 0)]: "k1",
      [at(2, 4, 0)]: "k2",
      [at(1, 7, 1)]: "r0",
      [at(1, 6, 2)]: "r0",
    });
    const next = game.play(state, { from: at(1, 6, 2), to: at(1, 6, 0) });
    expect(next.out).toEqual([false, true, false]);
    expect(next.turn).toBe(2);
    expect(next.board).not.toContain("k1");
  });
  it("can be played to the end by three robots", () => {
    let state = game.newGame();
    for (let i = 0; i < 700 && !state.over; i++) state = game.play(state, game.robotMove(state));
    expect(state.over).toBe(true);
  }, 120_000);
});

describe("online rooms", () => {
  const page = starter("tictactoe");

  it("knows which games can be played online", () => {
    expect(onlinePlayers(page)).toBe(2);
    expect(onlinePlayers(starter("chess3"))).toBe(3);
    expect(onlinePlayers(starter("snake"))).toBe(0);
  });
  it("seats friends and passes moves along", async () => {
    const host = await createRoom("Tic", page);
    const friend = await joinRoom(host.id);
    expect(friend).toMatchObject({ seat: 1, seats: 2, code: page });
    await expect(joinRoom(host.id)).rejects.toMatchObject({ status: 409 });

    expect(await shareState(host.id, host.token, 0, '{"turn":1}')).toMatchObject({ accepted: true, version: 1 });
    expect(await readRoom(host.id, friend.token, 0)).toMatchObject({ version: 1, state: '{"turn":1}', players: 2 });
    expect((await readRoom(host.id, friend.token, 1)).state).toBeUndefined();
    // A move made from an old picture of the game is turned down.
    expect(await shareState(host.id, friend.token, 0, "{}")).toMatchObject({ accepted: false, state: '{"turn":1}' });
  });
  it("keeps strangers and rude things out", async () => {
    const host = await createRoom("Tic", page);
    await expect(readRoom(host.id, "guess", 0)).rejects.toMatchObject({ status: 403 });
    await expect(joinRoom("ZZZZZZ")).rejects.toMatchObject({ status: 404 });
    expect(() => shareState(host.id, host.token, 0, '{"note":["sh1t"]}')).toThrow();
    await expect(createRoom("x", starter("snake"))).rejects.toMatchObject({ status: 400 });
    await expect(createRoom("x", page + "<!-- porn -->")).rejects.toMatchObject({ status: 400 });
  });
});
