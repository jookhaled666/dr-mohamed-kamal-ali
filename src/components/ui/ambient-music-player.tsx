'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { Volume2, VolumeX, Music } from 'lucide-react';

interface AmbientMusicPlayerProps {
  lang?: 'ar' | 'en';
  src?: string;
}

/**
 * Luxury Reception Ambient Music Player
 * - Preloads `/audio/reception-music.mp3` immediately on mount for 0ms latency.
 * - Attempts instant playback on load; if blocked by browser autoplay policy,
 *   keeps active listeners across pointer/touch/click/key/wheel until playback
 *   actually succeeds (never disarming early on non-activating events like wheel).
 * - Smooth, immediate fade-in without abrupt spikes.
 */
export function AmbientMusicPlayer({
  lang = 'ar',
  src = '/audio/reception-music.mp3',
}: AmbientMusicPlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [userMuted, setUserMuted] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const userMutedRef = useRef(false);
  const isPlayingRef = useRef(false);
  const isAttemptingRef = useRef(false);
  const fadeIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Web Audio API fallback refs (used only if external MP3 cannot load)
  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const synthNodesRef = useRef<{ stop: () => void } | null>(null);
  const useSynthFallbackRef = useRef(false);

  const TARGET_VOLUME = 0.28;

  const stopFade = () => {
    if (fadeIntervalRef.current) {
      clearInterval(fadeIntervalRef.current);
      fadeIntervalRef.current = null;
    }
  };

  const startAmbientSynth = useCallback(() => {
    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return false;

      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioContextClass();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      if (synthNodesRef.current && masterGainRef.current) {
        masterGainRef.current.gain.cancelScheduledValues(ctx.currentTime);
        masterGainRef.current.gain.setTargetAtTime(0.14, ctx.currentTime, 0.3);
        return true;
      }

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.02, ctx.currentTime);
      masterGain.gain.setTargetAtTime(0.14, ctx.currentTime, 0.45);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(620, ctx.currentTime);
      filter.Q.setValueAtTime(0.7, ctx.currentTime);

      filter.connect(masterGain);
      masterGain.connect(ctx.destination);
      masterGainRef.current = masterGain;

      const freqs = [146.83, 220.0, 329.63, 369.99, 554.37];
      const oscillators: OscillatorNode[] = [];
      const lfos: OscillatorNode[] = [];

      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const oscGain = ctx.createGain();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        osc.detune.setValueAtTime((idx - 2) * 3.5, ctx.currentTime);
        oscGain.gain.setValueAtTime(idx === 0 ? 0.28 : 0.14, ctx.currentTime);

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

      return ctx.state === 'running';
    } catch {
      return false;
    }
  }, []);

  const pauseAmbientSynth = useCallback(() => {
    const ctx = audioCtxRef.current;
    const gain = masterGainRef.current;
    if (ctx && gain) {
      gain.gain.cancelScheduledValues(ctx.currentTime);
      gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.2);
    }
  }, []);

  const startPlayback = useCallback(async (): Promise<boolean> => {
    if (isPlayingRef.current || isAttemptingRef.current) return isPlayingRef.current;
    isAttemptingRef.current = true;
    stopFade();

    try {
      if (!useSynthFallbackRef.current && audioRef.current) {
        const audio = audioRef.current;
        audio.volume = 0.08; // Immediately audible on start, then smooth fade to TARGET_VOLUME
        await audio.play();

        isPlayingRef.current = true;
        setIsPlaying(true);

        fadeIntervalRef.current = setInterval(() => {
          if (!audioRef.current) return stopFade();
          if (audioRef.current.volume < TARGET_VOLUME - 0.03) {
            audioRef.current.volume = Math.min(TARGET_VOLUME, audioRef.current.volume + 0.04);
          } else {
            audioRef.current.volume = TARGET_VOLUME;
            stopFade();
          }
        }, 50);

        return true;
      }

      if (useSynthFallbackRef.current) {
        const started = startAmbientSynth();
        if (started) {
          isPlayingRef.current = true;
          setIsPlaying(true);
          return true;
        }
      }
      return false;
    } catch {
      return false;
    } finally {
      isAttemptingRef.current = false;
    }
  }, [startAmbientSynth]);

  const stopPlayback = useCallback(() => {
    stopFade();
    isPlayingRef.current = false;
    setIsPlaying(false);

    if (audioRef.current && !audioRef.current.paused) {
      const audio = audioRef.current;
      fadeIntervalRef.current = setInterval(() => {
        if (audio.volume > 0.04) {
          audio.volume = Math.max(0, audio.volume - 0.05);
        } else {
          audio.volume = 0;
          audio.pause();
          stopFade();
        }
      }, 35);
    }
    pauseAmbientSynth();
  }, [pauseAmbientSynth]);

  // Pre-buffer MP3 immediately on mount & try auto-play + unlock on first valid user gesture
  useEffect(() => {
    const savedMute =
      typeof window !== 'undefined' && sessionStorage.getItem('clinic_music_muted') === '1';
    if (savedMute) {
      userMutedRef.current = true;
      setUserMuted(true);
    }

    const audio = new Audio(src);
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = 0.08;
    audioRef.current = audio;

    const handleAudioError = () => {
      useSynthFallbackRef.current = true;
    };
    audio.addEventListener('error', handleAudioError);

    // Start pre-buffering immediately (non-blocking)
    audio.load();

    const unlockEvents = ['pointerdown', 'touchstart', 'touchend', 'mousedown', 'click', 'keydown', 'wheel'];

    const removeUnlockListeners = () => {
      unlockEvents.forEach((ev) => window.removeEventListener(ev, tryUnlockAndPlay, true));
    };

    async function tryUnlockAndPlay(e?: Event) {
      if (userMutedRef.current || isPlayingRef.current) {
        if (isPlayingRef.current) removeUnlockListeners();
        return;
      }
      // If user clicked the music toggle itself, let toggleMusic handle it
      if (e && (e.target as HTMLElement | null)?.closest('[data-music-toggle="true"]')) {
        return;
      }
      const ok = await startPlayback();
      if (ok) {
        removeUnlockListeners();
      }
    }

    if (!savedMute) {
      // Attempt immediate playback first (works on browsers allowing autoplay)
      tryUnlockAndPlay();

      // Keep listeners active until play() genuinely succeeds
      unlockEvents.forEach((ev) =>
        window.addEventListener(ev, tryUnlockAndPlay, { capture: true, passive: true })
      );
    }

    // Pause cleanly when switching tabs; resume on return if active
    const handleVisibility = () => {
      if (document.hidden && isPlayingRef.current) {
        stopFade();
        if (audioRef.current && !audioRef.current.paused) {
          audioRef.current.pause();
        }
        pauseAmbientSynth();
        isPlayingRef.current = false;
        setIsPlaying(false);
      } else if (!document.hidden && !userMutedRef.current && !isPlayingRef.current) {
        startPlayback();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      removeUnlockListeners();
      document.removeEventListener('visibilitychange', handleVisibility);
      audio.removeEventListener('error', handleAudioError);
      stopFade();
      audio.pause();
      audioRef.current = null;
      if (synthNodesRef.current) {
        synthNodesRef.current.stop();
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [src, startPlayback, pauseAmbientSynth]);

  const toggleMusic = async () => {
    if (isPlayingRef.current) {
      userMutedRef.current = true;
      setUserMuted(true);
      if (typeof window !== 'undefined') sessionStorage.setItem('clinic_music_muted', '1');
      stopPlayback();
    } else {
      userMutedRef.current = false;
      setUserMuted(false);
      if (typeof window !== 'undefined') sessionStorage.removeItem('clinic_music_muted');
      await startPlayback();
    }
  };

  const label =
    lang === 'ar'
      ? isPlaying
        ? 'إيقاف موسيقى الاستقبال'
        : 'تشغيل موسيقى الاستقبال'
      : isPlaying
      ? 'Mute Reception Music'
      : 'Play Reception Music';

  return (
    <button
      type="button"
      data-music-toggle="true"
      onClick={toggleMusic}
      aria-label={label}
      title={label}
      className={`fixed top-3 end-3 sm:top-4 sm:end-5 z-50 flex items-center gap-2 px-3 py-2 rounded-full backdrop-blur-md border transition-colors duration-200 shadow-[0_6px_20px_rgba(0,0,0,0.28)] cursor-pointer select-none ${
        isPlaying
          ? 'bg-[#1a73e8]/30 border-[#8ab4f8]/50 text-white hover:bg-[#1a73e8]/45'
          : userMuted
          ? 'bg-[#131314]/80 border-white/20 text-gray-300 hover:bg-[#131314]/95 hover:text-white'
          : 'bg-[#1a73e8]/20 border-[#8ab4f8]/60 text-white hover:bg-[#1a73e8]/35'
      }`}
    >
      {isPlaying ? (
        <>
          <Volume2 className="w-4 h-4 text-[#8ab4f8] shrink-0" />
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
          {userMuted ? (
            <VolumeX className="w-4 h-4 text-gray-400 shrink-0" />
          ) : (
            <Music className="w-4 h-4 text-[#8ab4f8] animate-pulse shrink-0" />
          )}
          <span className="hidden md:inline text-[11px] font-medium text-gray-200">
            {lang === 'ar'
              ? userMuted
                ? 'الصوت مكتوم'
                : 'تشغيل الموسيقى'
              : userMuted
              ? 'Muted'
              : 'Play Music'}
          </span>
        </>
      )}
    </button>
  );
}
