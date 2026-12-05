import { useId } from "react";

type NakiliLogoProps = {
  size?: number;
  title?: string;
};

const shapes = {
  regular: {
    house: "M118 244 256 124l138 120v124a36 36 0 0 1-36 36H154a36 36 0 0 1-36-36Z",
    houseStroke: 28,
    check: "m180 264 26 26 50-52",
    checkStroke: 30,
    topBar: "M282 266h52",
    bottomBar: "M184 334h144",
    barStroke: 26,
    sparkle: "M404 74c6 24 14 32 38 38-24 6-32 14-38 38-6-24-14-32-38-38 24-6 32-14 38-38Z",
  },
  bold: {
    house: "M108 246 256 120l148 126v126a38 38 0 0 1-38 38H146a38 38 0 0 1-38-38Z",
    houseStroke: 38,
    check: "m174 268 28 28 54-56",
    checkStroke: 40,
    topBar: "M284 270h54",
    bottomBar: "M180 344h152",
    barStroke: 34,
    sparkle: "M408 62c7 30 17 40 46 46-29 7-39 17-46 46-7-29-17-39-46-46 29-6 39-16 46-46Z",
  },
};

export function NakiliLogo({ size = 46, title = "ארגני-לי" }: NakiliLogoProps) {
  const id = useId().replace(/:/g, "");
  const shape = size >= 64 ? shapes.regular : shapes.bold;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      role={title ? "img" : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <defs>
        <linearGradient id={`${id}-bg`} x1="56" y1="16" x2="456" y2="496" gradientUnits="userSpaceOnUse">
          <stop stopColor="#337D62" />
          <stop offset=".5" stopColor="#1D5240" />
          <stop offset="1" stopColor="#0D2B21" />
        </linearGradient>
        <linearGradient id={`${id}-gold`} x1="170" y1="220" x2="350" y2="360" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFF0C2" />
          <stop offset=".55" stopColor="#E9C26B" />
          <stop offset="1" stopColor="#C89B3C" />
        </linearGradient>
        <radialGradient
          id={`${id}-glow`}
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(142 88) rotate(48) scale(340)"
        >
          <stop stopColor="#fff" stopOpacity=".18" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="512" height="512" rx="118" fill={`url(#${id}-bg)`} />
      <rect width="512" height="512" rx="118" fill={`url(#${id}-glow)`} />
      {shape === shapes.regular && (
        <rect
          x="14"
          y="14"
          width="484"
          height="484"
          rx="106"
          fill="none"
          stroke={`url(#${id}-gold)`}
          strokeOpacity=".22"
          strokeWidth="3"
        />
      )}
      <path d={shape.house} fill="#fff" fillOpacity=".08" />
      <path d={shape.house} fill="none" stroke="#F6FBF7" strokeWidth={shape.houseStroke} strokeLinejoin="round" />
      <path
        d={shape.check}
        fill="none"
        stroke={`url(#${id}-gold)`}
        strokeWidth={shape.checkStroke}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={shape.topBar}
        fill="none"
        stroke="#F6FBF7"
        strokeOpacity=".92"
        strokeWidth={shape.barStroke}
        strokeLinecap="round"
      />
      <path
        d={shape.bottomBar}
        fill="none"
        stroke="#F6FBF7"
        strokeOpacity=".58"
        strokeWidth={shape.barStroke}
        strokeLinecap="round"
      />
      <path d={shape.sparkle} fill={`url(#${id}-gold)`} />
    </svg>
  );
}
