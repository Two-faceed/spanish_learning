import { ImageResponse } from "next/og";

export const size = {
  width: 180,
  height: 180,
};
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          position: "relative",
          background: "#AA151B",
        }}
      >
        {/* Top Red Band (25%) */}
        <div
          style={{
            width: "100%",
            height: "25%",
            background: "linear-gradient(180deg, #D91627 0%, #AA151B 100%)",
            display: "flex",
          }}
        />
        {/* Middle Gold Band (50%) */}
        <div
          style={{
            width: "100%",
            height: "50%",
            background: "linear-gradient(180deg, #FFD000 0%, #F1BF00 100%)",
            display: "flex",
            alignItems: "center",
            paddingLeft: "36px",
          }}
        >
          {/* Minimalist Spanish Shield Emblem */}
          <div
            style={{
              width: "42px",
              height: "54px",
              borderRadius: "6px 6px 22px 22px",
              border: "3px solid #7A3B00",
              background: "#C60B1E",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              position: "relative",
            }}
          >
            <div style={{ display: "flex", width: "100%", height: "50%" }}>
              <div style={{ width: "50%", height: "100%", background: "#C60B1E" }} />
              <div style={{ width: "50%", height: "100%", background: "#F5F5F5" }} />
            </div>
            <div style={{ display: "flex", width: "100%", height: "50%" }}>
              <div style={{ width: "50%", height: "100%", background: "#F6C90E" }} />
              <div style={{ width: "50%", height: "100%", background: "#C60B1E" }} />
            </div>
          </div>
        </div>
        {/* Bottom Red Band (25%) */}
        <div
          style={{
            width: "100%",
            height: "25%",
            background: "linear-gradient(180deg, #B8141E 0%, #8F0E15 100%)",
            display: "flex",
          }}
        />
      </div>
    ),
    { ...size }
  );
}
