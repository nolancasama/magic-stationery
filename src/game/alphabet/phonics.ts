/** Load only the sound for the letter currently on screen. A missing or
 * unsupported clip leaves the sound button hidden. */
export function loadPhonics(soundId: string): Promise<HTMLAudioElement | undefined> {
  return new Promise((resolve) => {
    const clip = new Audio();
    const finish = (ready: boolean) => {
      window.clearTimeout(timeout);
      clip.removeEventListener("canplay", available);
      clip.removeEventListener("error", unavailable);
      resolve(ready ? clip : undefined);
    };
    const available = () => finish(true);
    const unavailable = () => finish(false);
    const timeout = window.setTimeout(unavailable, 3000);
    clip.addEventListener("canplay", available);
    clip.addEventListener("error", unavailable);
    clip.preload = "auto";
    clip.src = `${import.meta.env.BASE_URL}audio/phonics/${soundId}.m4a`;
    clip.load();
  });
}

export async function playPhonics(clip: HTMLAudioElement | undefined): Promise<void> {
  if (!clip || clip.error) return;
  clip.currentTime = 0;
  await new Promise<void>((resolve) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      clip.removeEventListener("ended", finish);
      clip.removeEventListener("error", finish);
      clip.removeEventListener("pause", finish);
      resolve();
    };
    // Guard against browsers that never deliver an end event.
    const timer = setTimeout(finish, 10000);
    clip.addEventListener("ended", finish);
    clip.addEventListener("error", finish);
    clip.addEventListener("pause", finish);
    void clip.play().catch(finish);
  });
}
