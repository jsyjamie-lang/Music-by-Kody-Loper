import { useState } from 'react';
import { Disc3 } from 'lucide-react';

interface CoverImageProps {
  src: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  zoom?: boolean;
  label?: string;
}

export function CoverImage({
  src,
  alt,
  className = '',
  imgClassName = '',
  zoom = false,
  label,
}: CoverImageProps) {
  const [failed, setFailed] = useState(false);

  return (
    <div className={`relative overflow-hidden bg-surface-container-high ${className}`}>
      {!failed ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`w-full h-full object-cover transition-transform duration-300 ease-out ${
            zoom ? 'scale-[1.08]' : ''
          } ${imgClassName}`}
        />
      ) : (
        <div
          role="img"
          aria-label={alt}
          className="w-full h-full bg-gradient-to-br from-surface-variant via-surface-container to-surface-container-lowest flex flex-col items-center justify-center gap-2 p-4 text-center"
        >
          <Disc3 className="w-8 h-8 text-primary/70" aria-hidden="true" />
          {label ? (
            <span className="font-headline text-sm tracking-wide text-on-surface-variant line-clamp-2">
              {label}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}
