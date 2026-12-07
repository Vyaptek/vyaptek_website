import { useState } from 'react';
import type { Screenshot } from '../types';
import './DeviceFrame.css';

interface DeviceFrameProps {
  shot: Screenshot;
  priority?: boolean;
  className?: string;
}

export default function DeviceFrame({ shot, priority = false, className = '' }: DeviceFrameProps) {
  const [failed, setFailed] = useState(false);
  return (
    <figure className={`device device-${shot.device} ${className}`} data-testid="device-frame">
      {shot.device === 'desktop' && (
        <div className="device-bar" aria-hidden="true"><span /><span /><span /></div>
      )}
      <div className="device-screen" style={{ aspectRatio: `${shot.width} / ${shot.height}` }}>
        {!failed && (
          <img
            src={shot.src}
            alt={shot.alt}
            width={shot.width}
            height={shot.height}
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : 'auto'}
            decoding="async"
            onError={() => setFailed(true)}
          />
        )}
      </div>
    </figure>
  );
}
