'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { Volume2, VolumeX, Music } from 'lucide-react';

interface AmbientMusicPlayerProps {
  lang?: 'ar' | 'en';
  src?: string;
}

/**
 * Luxury Reception Ambient Music Player
 * - Automatically starts with a gentle fade-in on the visitor's first interaction
 *   (touch/scroll on mobile, click/tap/key on desktop) to respect browser autoplay policies.
 * - Uses `/audio/reception-music.mp3` if present in `public/audio/`.
 * - Falls back seamlessly to a built-in, copyright-free warm ambient soundscape
 *   synthesized via Web Audio API so reception music works immediately out of the box.
 */
export function AmbientMusicPlayer({
  lang = 'ar',
  src = '/audio/reception-music.mp3',
}: AmbientMusicPlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [userMuted, setUserMuted] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mp3AvailableRef = useRef<boolean | null>(null);
  const fadeIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Web Audio API fallback refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const synthNodesRef = useRef<{ stop: () => void } | null>(null);

  const TARGET_VOLUME = 0.25;

  const stopFade = () => {
    if (fadeIntervalRef.current) {
      clearInterval(fadeIntervalRef.current);
      fadeIntervalRef.current = null;
    }
  };

  // Start warm, calm ambient pad using Web Audio API (fallback if no MP3 file exists)
  const startAmbientSynth = useCallback(() => {
    try {
      const AudioContextClass =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return false;

      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioContextClass();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume();
      }

      if (synthNodesRef.current && masterGainRef.current) {
        masterGainRef.current.gain.cancelScheduledValues(ctx.currentTime);
        masterGainRef.current.gain.setTargetAtTime(0.14, ctx.currentTime, 1.2);
        return true;
      }

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      masterGain.gain.setTargetAtTime(0.14, ctx.currentTime, 1.5);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(620, ctx.currentTime);
      filter.Q.setValueAtTime(0.7, ctx.currentTime);

      filter.connect(masterGain);
      masterGain.connect(ctx.destination);
      masterGainRef.current = masterGain;

      // Warm Dmaj9 ambient chord frequencies (Hz): D3, A3, E4, F#4, C#5
      const freqs = [146.83, 220.0, 329.63, 369.99, 554.37];
      const oscillators: OscillatorNode[] = [];
      const lfos: OscillatorNode[] = [];

      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const oscGain = ctx.createGain();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        // Subtle detune for lush spa warmth
        osc.detune.setValueAtTime((idx - 2) * 3.5, ctx.currentTime);

        oscGain.gain.setValueAtTime(idx === 0 ? 0.28 : 0.14, ctx.currentTime);

        // Slow breathing LFO per voice
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(0.08 + idx * 0.025, ctx.currentTime);
        lfoGain.gain.setValueAtTime(0.04, ctx.currentTime);

        lfo.connect(lfoGain);
        lfoGain.connect(oscGain.gain);

        osc.connect(oscGain);
        oscGain.connect(filter);

        osc.start();
        lfo.start();
        oscillators.push(osc);
        lfos.push(lfo);
      });

      synthNodesRef.current = {
        stop: () => {
          oscillators.forEach((o) => {
            try { o.stop(); } catch {}
          });
          lfos.forEach((l) => {
            try { l.stop(); } catch {}
          });
          synthNodesRef.current = null;
        },
      };

      return true;
    } catch {
      return false;
    }
  }, []);

  const pauseAmbientSynth = useCallback(() => {
    const ctx = audioCtxRef.current;
    const gain = masterGainRef.current;
    if (ctx && gain) {
      gain.gain.cancelScheduledValues(ctx.currentTime);
      gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.35);
    }
  }, []);

  // Check if custom MP3 file exists in /public/audio/
  useEffect(() => {
    let cancelled = false;
    fetch(src, { method: 'HEAD' })
      .then((res) => {
        if (!cancelled) {
          mp3AvailableRef.current = res.ok;
        }
      })
      .catch(() => {
        if (!cancelled) {
          mp3AvailableRef.current = false;
        }
      });

    return () => {
      cancelled = true;
    };
  }, [src]);

  const startPlayback = useCallback(async () => {
    stopFade();

    // If MP3 exists (or not yet checked, try MP3 first if available)
    if (mp3AvailableRef.current !== false) {
      if (!audioRef.current) {
        const audio = new Audio(src);
        audio.loop = true;
        audio.preload = 'auto';
        audio.volume = 0;
        audioRef.current = audio;
      }

      const audio = audioRef.current;
      try {
        audio.volume = 0;
        await audio.play();
        mp3AvailableRef.current = true;
        setIsPlaying(true);

        // Smooth fade-in
        fadeIntervalRef.current = setInterval(() => {
          if (!audioRef.current) return stopFade();
          if (audioRef.current.volume < TARGET_VOLUME - 0.02) {
            audioRef.current.volume = Math.min(TARGET_VOLUME, audioRef.current.volume + 0.02);
          } else {
            audioRef.current.volume = TARGET_VOLUME;
            stopFade();
          }
        }, 80);
        return;
      } catch {
        // If MP3 failed to load (e.g. 404), fall back to built-in ambient synth
        mp3AvailableRef.current = false;
      }
    }

    // Fallback: Built-in luxury ambient soundscape
    const started = startAmbientSynth();
    if (started) {
      setIsPlaying(true);
    }
  }, [src, startAmbientSynth]);

  const stopPlayback = useCallback(() => {
    stopFade();
    if (audioRef.current && !audioRef.current.paused) {
      const audio = audioRef.current;
      fadeIntervalRef.current = setInterval(() => {
        if (audio.volume > 0.03) {
          audio.volume = Math.max(0, audio.volume - 0.03);
        } else {
          audio.volume = 0;
          audio.pause();
          stopFade();
        }
      }, 50);
    }
    pauseAmbientSynth();
    setIsPlaying(false);
  }, [pauseAmbientSynth]);

  // Auto-start on first user interaction (scroll-touch on mobile, click/tap/key on desktop)
  useEffect(() => {
    const savedMute = typeof window !== 'undefined' && sessionStorage.getItem('clinic_music_muted') === '1';
    if (savedMute) {
      setUserMuted(true);
      return;
    }

    const handleFirstInteraction = () => {
      if (hasInteracted || userMuted) return;
      setHasInteracted(true);
      startPlayback();
    };

    const events = ['pointerdown', 'touchstart', 'click', 'keydown'];
    events.forEach((ev) => window.addEventListener(ev, handleFirstInteraction, { once: true, passive: true }));

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, handleFirstInteraction));
    };
  }, [hasInteracted, userMuted, startPlayback]);

  // Pause gracefully when browser tab is hidden
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden && isPlaying) {
        stopPlayback();
      } else if (!document.hidden && hasInteracted && !userMuted) {
        startPlayback();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isPlaying, hasInteracted, userMuted, startPlayback, stopPlayback]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopFade();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (synthNodesRef.current) {
        synthNodesRef.current.stop();
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const toggleMusic = () => {
    setHasInteracted(true);
    if (isPlaying) {
      setUserMuted(true);
      if (typeof window !== 'undefined') sessionStorage.setItem('clinic_music_muted', '1');
      stopPlayback();
    } else {
      setUserMuted(false);
      if (typeof window !== 'undefined') sessionStorage.removeItem('clinic_music_muted');
      startPlayback();
    }
  };

  const label = lang === 'ar'
    ? (isPlaying ? 'إيقاف موسيقى الاستقبال' : 'تشغيل موسيقى الاستقبال')
    : (isPlaying ? 'Mute Reception Music' : 'Play Reception Music');

  return (
    <button
      type="button"
      onClick={toggleMusic}
      aria-label={label}
      title={label}
      className={`fixed top-3 end-3 sm:top-4 sm:end-5 z-50 flex items-center gap-2 px-3 py-2 rounded-full backdrop-blur-2xl border transition-all duration-300 shadow-[0_8px_24px_rgba(0,0,0,0.28)] cursor-pointer select-none ${
        isPlaying
          ? 'bg-[#1a73e8]/25 border-[#8ab4f8]/50 text-white hover:bg-[#1a73e8]/35'
          : 'bg-[#131314]/75 border-white/20 text-gray-300 hover:bg-[#131314]/90 hover:text-white'
      }`}
    >
      {isPlaying ? (
        <>
          <Volume2 className="w-4 h-4 text-[#8ab4f8] shrink-0" />
          {/* Subtle animated equalizer bars */}
          <span className="flex items-end gap-[2px] h-3" aria-hidden="true">
            <span className="w-[2px] bg-[#8ab4f8] rounded-full animate-[pulse_0.9s_ease-in-out_infinite] h-2" />
            <span className="w-[2px] bg-[#8ab4f8] rounded-full animate-[pulse_0.6s_ease-in-out_infinite_0.2s] h-3" />
            <span className="w-[2px] bg-[#8ab4f8] rounded-full animate-[pulse_1.1s_ease-in-out_infinite_0.4s] h-1.5" />
          </span>
          <span className="hidden md:inline text-[11px] font-medium text-[#e8eaed]">
            {lang === 'ar' ? 'موسيقى الاستقبال' : 'Reception Audio'}
          </span>
        </>
      ) : (
        <>
          {hasInteracted ? (
            <VolumeX className="w-4 h-4 text-gray-400 shrink-0" />
          ) : (
            <Music className="w-4 h-4 text-[#8ab4f8] shrink-0" />
          )}
          <span className="hidden md:inline text-[11px] font-medium text-gray-300">
            {lang === 'ar' ? (hasInteracted ? 'الصوت مكتوم' : 'موسيقى الاستقبال') : (hasInteracted ? 'Muted' : 'Reception Audio')}
          </span>
        </>
      )}
    </button>
  );
}

