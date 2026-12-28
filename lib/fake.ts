/** Canned answers for FAKE_AI=1, so the app can be tried without a key. */

export const FAKE_GAME = `<!doctype html>
<html>
<head>
<title>Pop the Bubble</title>
<style>
  body { margin: 0; height: 100vh; overflow: hidden; background: #bde0fe; font-family: sans-serif; }
  #practice { margin: 0; padding: 8px; text-align: center; background: #ffd166; font-weight: bold; }
  #info { text-align: center; font-size: 22px; padding: 10px; }
  #bubble { position: absolute; width: 80px; height: 80px; border-radius: 50%; border: 0;
            background: hotpink; font-size: 36px; cursor: pointer; }
</style>
</head>
<body>
<p id="practice">Practice mode: the robot is not connected yet, so every new game is this one.</p>
<div id="info">Pop the bubble! Score: 0</div>
<button id="bubble">🫧</button>
<script>
  // Count how many bubbles you pop.
  let score = 0;
  const bubble = document.getElementById("bubble");
  function jump() {
    bubble.style.left = Math.random() * (innerWidth - 80) + "px";
    bubble.style.top = 100 + Math.random() * (innerHeight - 180) + "px";
  }
  bubble.onclick = () => {
    score++;
    document.getElementById("info").textContent = "Pop the bubble! Score: " + score;
    jump();
  };
  jump();
</script>
</body>
</html>
`;

/** A pretend change that turns the page background yellow. */
export function fakeEdit(code: string): string {
  const line = code.split("\n").find((l) => l.includes("</style>")) ?? "</style>";
  return `<<<<<<< SEARCH
${line}
=======
  body { background: #ffd166 !important; }
${line}
>>>>>>> REPLACE`;
}

export async function* drip(text: string) {
  for (let i = 0; i < text.length; i += 40) {
    await new Promise((resolve) => setTimeout(resolve, 15));
    yield text.slice(i, i + 40);
  }
}
