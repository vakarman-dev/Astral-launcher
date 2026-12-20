// Isometric icons for instance covers. All tiles are generated locally.
import { memo } from "react";
export const Block = memo(function Block({ id = 0 }: { id?: number }) {
  const atlas = [
    ["#88c85a", "#64af43", "#4a853f", "#7d604e", "#a38260", "#6b5344"],
    ["#cd99fe", "#ab78de", "#7741ae", "#6841a4", "#9956e8", "#4c397f"],
    ["#d0e6ff", "#8ec4f5", "#79a1e2", "#627fd6", "#83a8f3", "#5363bb"],
    ["#f68756", "#b75332", "#8d3f33", "#7b352c", "#a24d3c", "#572834"],
  ][id % 4];
  return (
    <svg className="block-art" viewBox="0 0 64 68" aria-hidden="true">
      {[
        "matrix(3.75 1.8 -3.75 1.8 32 2)",
        "matrix(3.75 1.8 0 4 2 16.4)",
        "matrix(3.75 -1.8 0 4 32 30.8)",
      ].map((transform, n) => (
        <g key={n} transform={transform}>
          {Array.from({ length: 64 }, (_, i) => {
            const x = i % 8,
              y = i >> 3;
            const k = (i * i * 127 + i * 31 + x * 13 + n * 97) % 43;
            const l = n === 0 ? 0 : y < 1 + ((x * 37) % 3) ? 1 : 3;
            const color =
              n === 0
                ? atlas[k % 4 === 0 ? 1 : 0]
                : atlas[l + ((k % 5) % (l === 3 ? 3 : 2))];
            return (
              <rect
                key={i}
                x={x}
                y={y}
                width={1.04}
                height={1.04}
                fill={color}
              />
            );
          })}
          <rect
            width="8"
            height="8"
            fill={["#FFFFFF17", "#51383013", "#09052345"][n]}
          />
        </g>
      ))}
    </svg>
  );
});
