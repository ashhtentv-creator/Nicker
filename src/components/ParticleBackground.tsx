import { useEffect, useRef } from 'react';
import { useTheme } from '../lib/theme';

interface Particle {
  x: number;
  y: number;
  r: number;
  speedY: number;
  speedX: number;
  driftPhase: number;
  alpha: number;
  color: string;
}

export function ParticleBackground() {
  const { isDark } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let width = 0;
    let height = 0;
    let particles: Particle[] = [];

    const createParticle = (startY?: number): Particle => {
      const tintRoll = Math.random();
      const color =
        tintRoll < 0.14
          ? '239, 68, 68' // faint Pokéball red ember
          : tintRoll < 0.55
            ? '244, 244, 245' // soft white flake
            : '161, 161, 170'; // muted cool slate dot
      return {
        x: Math.random() * width,
        y: startY !== undefined ? startY : Math.random() * height,
        r: 1.0 + Math.random() * 2.1,
        speedY: 0.22 + Math.random() * 0.52,
        speedX: (Math.random() - 0.5) * 0.18,
        driftPhase: Math.random() * Math.PI * 2,
        alpha: 0.12 + Math.random() * 0.26,
        color,
      };
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = Math.min(48, Math.max(22, Math.floor((width * height) / 22000)));
      particles = Array.from({ length: targetCount }, () => createParticle());
    };

    const drawStatic = () => {
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${p.color}, ${p.alpha})`;
        ctx.fill();
      }
    };

    let tick = 0;
    const render = () => {
      tick += 0.01;
      ctx.clearRect(0, 0, width, height);

      for (const p of particles) {
        p.y += p.speedY;
        p.x += p.speedX + Math.sin(tick + p.driftPhase) * 0.14;

        if (p.y > height + 8) {
          p.y = -8;
          p.x = Math.random() * width;
        }
        if (p.x < -8) {
          p.x = width + 8;
        } else if (p.x > width + 8) {
          p.x = -8;
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${p.color}, ${p.alpha})`;
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(render);
    };

    resize();
    if (prefersReducedMotion) {
      drawStatic();
    } else {
      rafId = window.requestAnimationFrame(render);
    }

    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  return (
    <div
      className={`pointer-events-none fixed inset-0 overflow-hidden transition-opacity duration-200 ${
        isDark ? 'opacity-100' : 'opacity-20'
      }`}
      aria-hidden="true"
    >
      {/* Subtle crimson aura behind brand header */}
      <div
        className="absolute left-1/2 top-[-120px] h-[360px] w-[520px] -translate-x-1/2 rounded-full opacity-25 blur-[110px]"
        style={{ background: 'radial-gradient(circle, #dc2626 0%, transparent 70%)' }}
      />
      <canvas ref={canvasRef} className="h-full w-full" />
    </div>
  );
}
