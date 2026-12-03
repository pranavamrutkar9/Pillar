import React, { useState, useEffect } from 'react';
import { Flame, Clock } from 'lucide-react';

export default function HackathonTimer({ deadline }: { deadline: string }) {
  const [timeLeft, setTimeLeft] = useState<{ hours: number, minutes: number, seconds: number, total: number }>({ hours: 0, minutes: 0, seconds: 0, total: 0 });

  useEffect(() => {
    const calculateTimeLeft = () => {
      const difference = new Date(deadline).getTime() - new Date().getTime();
      if (difference > 0) {
        setTimeLeft({
          total: difference,
          hours: Math.floor((difference / (1000 * 60 * 60))),
          minutes: Math.floor((difference / 1000 / 60) % 60),
          seconds: Math.floor((difference / 1000) % 60)
        });
      } else {
        setTimeLeft({ total: 0, hours: 0, minutes: 0, seconds: 0 });
      }
    };

    calculateTimeLeft();
    const timer = setInterval(calculateTimeLeft, 1000);
    return () => clearInterval(timer);
  }, [deadline]);

  if (timeLeft.total <= 0) {
    return (
      <div className="inline-flex items-center gap-1.5 text-xs font-mono text-destructive bg-destructive/10 px-2.5 py-1 rounded-lg border border-destructive/25">
        <span>Deadline Reached</span>
      </div>
    );
  }

  const isCrunchMode = timeLeft.total <= 6 * 60 * 60 * 1000;

  return (
    <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono border transition-colors ${
      isCrunchMode 
        ? 'text-amber-500 bg-amber-500/10 border-amber-500/25'
        : 'text-foreground bg-muted/60 border-border'
    }`}>
      {isCrunchMode ? (
        <Flame className="w-3.5 h-3.5 text-amber-500 animate-pulse" />
      ) : (
        <Clock className="w-3.5 h-3.5 text-muted-foreground" />
      )}
      <span className="font-sans font-medium text-[11px] text-muted-foreground">
        {isCrunchMode ? 'Crunch:' : 'Remaining:'}
      </span>
      <span className="tabular-nums font-semibold">
        {String(timeLeft.hours).padStart(2, '0')}:
        {String(timeLeft.minutes).padStart(2, '0')}:
        {String(timeLeft.seconds).padStart(2, '0')}
      </span>
    </div>
  );
}
