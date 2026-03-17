import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Camera, Upload, Image } from 'lucide-react';
import { useIsMobile } from '@/hooks/use-mobile';

interface FileUploadButtonProps {
  onFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  blockId: string;
  accept?: string;
}

/**
 * Mobile: shows two buttons — camera and gallery.
 * Desktop: single "Из файла" button (no capture).
 */
export function FileUploadButton({ onFileSelect, blockId, accept = 'image/*' }: FileUploadButtonProps) {
  const isMobile = useIsMobile();
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  if (isMobile) {
    return (
      <div className="flex gap-1.5">
        <input ref={cameraRef} type="file" accept={accept} capture="environment" className="hidden"
          onChange={onFileSelect} data-block={blockId} />
        <Button variant="outline" size="sm" onClick={() => cameraRef.current?.click()}>
          <Camera className="w-3 h-3 mr-1" /> Камера
        </Button>
        <input ref={galleryRef} type="file" accept={accept} className="hidden"
          onChange={onFileSelect} data-block={blockId} />
        <Button variant="outline" size="sm" onClick={() => galleryRef.current?.click()}>
          <Image className="w-3 h-3 mr-1" /> Галерея
        </Button>
      </div>
    );
  }

  return (
    <label className="cursor-pointer inline-block">
      <input ref={fileRef} type="file" accept={accept} className="hidden"
        onChange={onFileSelect} data-block={blockId} />
      <Button variant="outline" size="sm" asChild>
        <span><Upload className="w-3 h-3 mr-1" /> Из файла</span>
      </Button>
    </label>
  );
}
