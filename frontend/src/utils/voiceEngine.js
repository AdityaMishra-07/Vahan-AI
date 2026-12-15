/* Web Speech API Voice Alert Engine */
export const synth =
  typeof window !== 'undefined' ? window.speechSynthesis : null;

let voiceCooldown = 0;

export const initVoices = () => {
  if (synth) {
    synth.getVoices();
    synth.onvoiceschanged = () => synth.getVoices();
  }
};

export const speak = (text, urgent = false) => {
  if (!synth) return;
  const now = Date.now();
  if (now - voiceCooldown < 7000) return;
  voiceCooldown = now;
  synth.cancel();
  const utt = new SpeechSynthesisUtterance(text);
  utt.rate = urgent ? 1.05 : 0.9;
  utt.pitch = urgent ? 1.2 : 1.0;
  utt.volume = 1;
  const voices = synth.getVoices();
  const enVoice = voices.find((v) => v.lang.startsWith('en'));
  if (enVoice) utt.voice = enVoice;
  synth.speak(utt);
};

export const cancelSpeech = () => {
  if (synth) synth.cancel();
};
