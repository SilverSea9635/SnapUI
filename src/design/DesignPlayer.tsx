import { useMemo } from 'react';
import { LivePreview } from '@/components/Preview/LivePreview';
import { createDesignSource } from './designSource';
import type { DesignManifest } from './types';

interface PlayerProps {
  manifest: DesignManifest;
  versionId: string;
}

export default function DesignPlayer({ manifest, versionId }: PlayerProps) {
  const code = useMemo(() => createDesignSource(manifest), [manifest]);

  return (
    <div className="design-player">
      <LivePreview
        key={versionId}
        code={code}
        title="交互原型试玩"
        compact
      />
    </div>
  );
}
