import { useCallback, useEffect, useRef, useState } from 'react';

export interface PlaybackState {
  /** Committed integer turn index whose end-state or active-transition base is shown (0..totalTurns). */
  currentTurn: number;
  /**
   * When animating turn `activeTransitionTurn`, progress runs from 0 -> 1.
   * When settled at `currentTurn`, `activeTransitionTurn` is null and `progress` is 1.
   */
  activeTransitionTurn: number | null;
  progress: number;
  isPlaying: boolean;
  speed: number;
}

export interface PlaybackControls {
  currentTurn: number;
  activeTransitionTurn: number | null;
  progress: number;
  isPlaying: boolean;
  speed: number;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  nextTurn: () => void;
  prevTurn: () => void;
  restart: () => void;
  seekTurn: (turn: number) => void;
  setSpeed: (speed: number) => void;
}

const BASE_TURN_DURATION_MS = 850;

export function usePlayback(totalTurns: number, canPlay: boolean): PlaybackControls {
  const [state, setState] = useState<PlaybackState>({
    currentTurn: 0,
    activeTransitionTurn: null,
    progress: 1,
    isPlaying: false,
    speed: 1,
  });

  const stateRef = useRef(state);
  stateRef.current = state;

  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);

  // Reset playback whenever totalTurns or validity changes
  useEffect(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    lastFrameTimeRef.current = null;
    setState((prev) => ({
      currentTurn: 0,
      activeTransitionTurn: null,
      progress: 1,
      isPlaying: false,
      speed: prev.speed,
    }));
  }, [totalTurns, canPlay]);

  useEffect(() => {
    if (!state.isPlaying || !canPlay || totalTurns === 0) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      lastFrameTimeRef.current = null;
      return;
    }

    const tick = (now: number) => {
      const prevTime = lastFrameTimeRef.current ?? now;
      const dt = Math.min(100, Math.max(0, now - prevTime));
      lastFrameTimeRef.current = now;

      setState((prev) => {
        if (!prev.isPlaying) return prev;
        const turnDuration = BASE_TURN_DURATION_MS / prev.speed;

        // If settled at end, stop playing
        if (prev.activeTransitionTurn === null && prev.currentTurn >= totalTurns) {
          return { ...prev, isPlaying: false, progress: 1 };
        }

        // Start next turn transition if idle
        let transitionTurn = prev.activeTransitionTurn;
        let nextProgress = prev.progress;
        if (transitionTurn === null) {
          transitionTurn = prev.currentTurn + 1;
          nextProgress = 0;
        }

        nextProgress += dt / turnDuration;

        if (nextProgress >= 1) {
          // Completed this turn
          if (transitionTurn >= totalTurns) {
            return {
              ...prev,
              currentTurn: totalTurns,
              activeTransitionTurn: null,
              progress: 1,
              isPlaying: false,
            };
          }
          // Immediately advance to next turn transition preserving leftover fraction
          const overflow = Math.min(0.9, nextProgress - 1);
          return {
            ...prev,
            currentTurn: transitionTurn,
            activeTransitionTurn: transitionTurn + 1,
            progress: overflow,
          };
        }

        return {
          ...prev,
          activeTransitionTurn: transitionTurn,
          progress: nextProgress,
        };
      });

      if (stateRef.current.isPlaying) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      lastFrameTimeRef.current = null;
    };
  }, [state.isPlaying, canPlay, totalTurns]);

  const play = useCallback(() => {
    if (!canPlay || totalTurns === 0) return;
    setState((prev) => {
      if (prev.currentTurn >= totalTurns && prev.activeTransitionTurn === null) {
        return {
          ...prev,
          currentTurn: 0,
          activeTransitionTurn: 1,
          progress: 0,
          isPlaying: true,
        };
      }
      if (prev.activeTransitionTurn === null && prev.currentTurn < totalTurns) {
        return {
          ...prev,
          activeTransitionTurn: prev.currentTurn + 1,
          progress: 0,
          isPlaying: true,
        };
      }
      return { ...prev, isPlaying: true };
    });
  }, [canPlay, totalTurns]);

  const pause = useCallback(() => {
    setState((prev) => ({ ...prev, isPlaying: false }));
  }, []);

  const togglePlay = useCallback(() => {
    if (stateRef.current.isPlaying) {
      pause();
    } else {
      play();
    }
  }, [pause, play]);

  const nextTurn = useCallback(() => {
    if (!canPlay || totalTurns === 0) return;
    setState((prev) => {
      const target = Math.min(totalTurns, prev.activeTransitionTurn ?? prev.currentTurn + 1);
      return {
        ...prev,
        currentTurn: target,
        activeTransitionTurn: null,
        progress: 1,
        isPlaying: false,
      };
    });
  }, [canPlay, totalTurns]);

  const prevTurn = useCallback(() => {
    if (!canPlay) return;
    setState((prev) => {
      const base = prev.activeTransitionTurn !== null ? prev.activeTransitionTurn - 1 : prev.currentTurn - 1;
      const target = Math.max(0, base);
      return {
        ...prev,
        currentTurn: target,
        activeTransitionTurn: null,
        progress: 1,
        isPlaying: false,
      };
    });
  }, [canPlay]);

  const restart = useCallback(() => {
    setState((prev) => ({
      ...prev,
      currentTurn: 0,
      activeTransitionTurn: null,
      progress: 1,
      isPlaying: false,
    }));
  }, []);

  const seekTurn = useCallback(
    (turn: number) => {
      const clamped = Math.max(0, Math.min(totalTurns, Math.round(turn)));
      setState((prev) => ({
        ...prev,
        currentTurn: clamped,
        activeTransitionTurn: null,
        progress: 1,
        isPlaying: false,
      }));
    },
    [totalTurns]
  );

  const setSpeed = useCallback((speed: number) => {
    setState((prev) => ({ ...prev, speed }));
  }, []);

  return {
    currentTurn: state.currentTurn,
    activeTransitionTurn: state.activeTransitionTurn,
    progress: state.progress,
    isPlaying: state.isPlaying,
    speed: state.speed,
    play,
    pause,
    togglePlay,
    nextTurn,
    prevTurn,
    restart,
    seekTurn,
    setSpeed,
  };
}
