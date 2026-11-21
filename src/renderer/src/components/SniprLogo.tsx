import React from 'react'

interface SniprLogoProps {
  size?: number
  className?: string
  withGlow?: boolean
}

export const SniprLogo: React.FC<SniprLogoProps> = ({
  size = 24,
  className = '',
  withGlow = true
}) => {
  return (
    <div
      style={{ width: size, height: size }}
      className={`relative inline-flex items-center justify-center flex-shrink-0 select-none ${className}`}
    >
      {/* Optional ambient back-glow */}
      {withGlow && (
        <div
          style={{ width: size * 1.4, height: size * 1.4 }}
          className="absolute -inset-1 rounded-full bg-cyan-500/25 blur-md pointer-events-none -z-10"
        />
      )}

      <svg
        viewBox="0 0 512 512"
        width={size}
        height={size}
        className="w-full h-full drop-shadow-md"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <radialGradient id="sniprBgGrad" cx="50%" cy="25%" r="75%">
            <stop offset="0%" stopColor="#161b2a" />
            <stop offset="50%" stopColor="#0b0e18" />
            <stop offset="100%" stopColor="#040509" />
          </radialGradient>

          <linearGradient id="sniprBladeTop" x1="10%" y1="0%" x2="90%" y2="100%">
            <stop offset="0%" stopColor="#67e8f9" />
            <stop offset="35%" stopColor="#06b6d4" />
            <stop offset="70%" stopColor="#0284c7" />
            <stop offset="100%" stopColor="#2563eb" />
          </linearGradient>

          <linearGradient id="sniprBladeBottom" x1="10%" y1="0%" x2="90%" y2="100%">
            <stop offset="0%" stopColor="#3b82f6" />
            <stop offset="40%" stopColor="#6366f1" />
            <stop offset="75%" stopColor="#8b5cf6" />
            <stop offset="100%" stopColor="#d946ef" />
          </linearGradient>

          <linearGradient id="sniprEdgeTop" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
            <stop offset="50%" stopColor="#a5f3fc" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="sniprEdgeBottom" x1="0%" y1="100%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f472b6" stopOpacity="0" />
            <stop offset="50%" stopColor="#c084fc" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.9" />
          </linearGradient>

          <linearGradient id="sniprRim" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.5" />
            <stop offset="30%" stopColor="#ffffff" stopOpacity="0.25" />
            <stop offset="70%" stopColor="#818cf8" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#c084fc" stopOpacity="0.4" />
          </linearGradient>

          <radialGradient id="sniprLaser" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="35%" stopColor="#38bdf8" />
            <stop offset="70%" stopColor="#0284c7" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Squircle Base with 1px luminous edge */}
        <rect
          x="28"
          y="28"
          width="456"
          height="456"
          rx="112"
          fill="url(#sniprBgGrad)"
          stroke="url(#sniprRim)"
          strokeWidth="6"
        />

        {/* Viewfinder tick brackets */}
        <path
          d="M 104 144 L 104 104 L 144 104"
          fill="none"
          stroke="#38bdf8"
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.4"
        />
        <path
          d="M 408 144 L 408 104 L 368 104"
          fill="none"
          stroke="#38bdf8"
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.4"
        />
        <path
          d="M 104 368 L 104 408 L 144 408"
          fill="none"
          stroke="#c084fc"
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.4"
        />
        <path
          d="M 408 368 L 408 408 L 368 408"
          fill="none"
          stroke="#c084fc"
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.4"
        />

        {/* Top Blade */}
        <path
          d="
            M 168 184
            C 168 140, 206 108, 260 108
            C 324 108, 368 144, 368 196
            C 368 226, 348 250, 316 266
            L 248 298
            C 222 310, 208 322, 208 340
            L 152 340
            C 152 300, 180 270, 222 250
            L 290 218
            C 308 210, 316 200, 316 190
            C 316 168, 292 152, 258 152
            C 224 152, 206 170, 206 190
            Z
          "
          fill="url(#sniprBladeTop)"
        />

        {/* Top Blade Specular Highlight */}
        <path
          d="
            M 174 184
            C 174 144, 210 114, 260 114
            C 320 114, 362 148, 362 196
          "
          fill="none"
          stroke="url(#sniprEdgeTop)"
          strokeWidth="8"
          strokeLinecap="round"
          opacity="0.95"
        />

        {/* Bottom Blade */}
        <path
          d="
            M 344 328
            C 344 372, 306 404, 252 404
            C 188 404, 144 368, 144 316
            C 144 286, 164 262, 196 246
            L 264 214
            C 290 202, 304 190, 304 172
            L 360 172
            C 360 212, 332 242, 290 262
            L 222 294
            C 204 302, 196 312, 196 322
            C 196 344, 220 360, 254 360
            C 288 360, 306 342, 306 322
            Z
          "
          fill="url(#sniprBladeBottom)"
        />

        {/* Bottom Blade Specular Highlight */}
        <path
          d="
            M 338 328
            C 338 368, 302 398, 252 398
            C 192 398, 150 364, 150 316
          "
          fill="none"
          stroke="url(#sniprEdgeBottom)"
          strokeWidth="8"
          strokeLinecap="round"
          opacity="0.95"
        />

        {/* Precision Razor Accent Wings */}
        <polygon points="320,132 384,132 352,192" fill="#38bdf8" opacity="0.85" />
        <polygon points="192,380 128,380 160,320" fill="#c084fc" opacity="0.85" />

        {/* Center Optical Focal Laser */}
        <circle cx="256" cy="256" r="20" fill="url(#sniprLaser)" />
        <circle cx="256" cy="256" r="8" fill="#ffffff" />
        <circle cx="256" cy="256" r="3.5" fill="#38bdf8" />
      </svg>
    </div>
  )
}
