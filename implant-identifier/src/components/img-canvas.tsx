"use client";
import { useEffect, useRef } from "react";
import type { Img } from "@/engine";

/** Renders an Img into a responsive canvas, with an SVG overlay in image pixel coordinates. */
export function ImgCanvas({
  img,
  children,
  svgProps,
  className = "",
}: {
  img: Img;
  children?: React.ReactNode;
  svgProps?: React.SVGProps<SVGSVGElement>;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.width = img.width;
    c.height = img.height;
    c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  }, [img]);
  return (
    <div className={`relative mx-auto h-fit w-full self-start overflow-hidden rounded-xl bg-black ${className}`} style={{ maxWidth: `min(100%, calc(70dvh * ${img.width / img.height}))` }}>
      <canvas ref={ref} className="block h-auto w-full" />
      <svg
        viewBox={`0 0 ${img.width} ${img.height}`}
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full touch-none select-none"
        {...svgProps}
      >
        {children}
      </svg>
    </div>
  );
}

/** Convert a pointer event to image-pixel coordinates of the given SVG. */
export function svgPoint(e: React.PointerEvent<SVGElement>, svg: SVGSVGElement) {
  const r = svg.getBoundingClientRect();
  const vb = svg.viewBox.baseVal;
  return { x: ((e.clientX - r.left) / r.width) * vb.width, y: ((e.clientY - r.top) / r.height) * vb.height };
}
