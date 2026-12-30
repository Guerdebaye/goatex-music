import React, { useEffect, useRef } from 'react';
import { audioEngine } from '../audio/AudioEngine';

interface VideoSurfaceProps {
  slotId: string;
  priority: number;
  className?: string;
  fit?: 'contain' | 'cover';
}

/**
 * Docks the single live HTMLVideoElement inside AudioEngine into this visible container
 * so video playback preserves uninterrupted Web Audio DSP, loops, and speed without reloading.
 */
export const VideoSurface: React.FC<VideoSurfaceProps> = ({
  slotId,
  priority,
  className = '',
  fit = 'contain',
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    const vid = audioEngine.getMediaElement();
    vid.style.objectFit = fit;
    audioEngine.registerVideoSlot(slotId, priority, el);
    return () => {
      audioEngine.registerVideoSlot(slotId, priority, null);
    };
  }, [slotId, priority, fit]);

  return (
    <div
      ref={hostRef}
      className={`relative w-full h-full bg-black overflow-hidden flex items-center justify-center ${className}`}
    />
  );
};
