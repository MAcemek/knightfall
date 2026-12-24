import { useEffect, useState } from 'react';

/**
 * The browser's own text to speech. Only voices that run on the device are used, so reading a lesson aloud
 * never sends anything over the network.
 */
export function useLocalVoice(): SpeechSynthesisVoice | null {
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    const pick = () => {
      const local = synth.getVoices().filter((v) => v.localService && v.lang.toLowerCase().startsWith('en'));
      setVoice(local.find((v) => v.default) ?? local[0] ?? null);
    };
    pick();
    synth.addEventListener('voiceschanged', pick);
    return () => synth.removeEventListener('voiceschanged', pick);
  }, []);
  return voice;
}

/**
 * Say `text` once, stopping when `id` changes or the component leaves. Returns true once the sentence for
 * `id` has been heard out.
 */
export function useSpeak(id: string, text: string, voice: SpeechSynthesisVoice | null, on: boolean, rate = 1): boolean {
  const [heard, setHeard] = useState<string | null>(null);
  useEffect(() => {
    setHeard(null);
    if (!on || !voice || !text) return;
    const synth = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(text.replaceAll('...', ' '));
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = rate;
    utterance.onend = () => setHeard(id);
    synth.cancel();
    synth.speak(utterance);
    return () => {
      utterance.onend = null;
      synth.cancel();
    };
  }, [id, text, voice, on, rate]);
  return heard === id;
}
