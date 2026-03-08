import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";

const articles = [
  {
    id: "inner-door",
    path: "/the-room",
    number: "01",
    title: "The Room",
    subtitle: "Ruangan Yang Tidak Pernah Kamu Tinggalkan",
    desc: "Tentang keputusan yang bukan lahir dari siapa kamu — tapi dari siapa kamu pernah terluka.",
    readTime: "8 menit",
  },
  {
    id: "love-paradox",
    path: "/love-paradox",
    number: "02",
    title: "Love Paradox",
    subtitle: "Ketidakmampuan untuk Memilih Cinta",
    desc: "Tentang seseorang yang berdiri di ambang pintu ketentraman, menunggu keyakinan yang tidak pernah dijanjikan siapapun.",
    readTime: "12 menit",
  },
  {
    id: "silent-words",
    path: "/silent-words",
    number: "03",
    title: "Silent Words",
    subtitle: "Ketika Kata-Kata Sulit Terucap",
    desc: "Tentang anak kecil yang belajar diam, dan semua yang ia simpan sampai hari ini.",
    readTime: "10 menit",
  },
  {
    id: "antinomy-of-intent",
    path: "/antinomy-of-intent",
    number: "04",
    title: "Antinomy of Intent",
    subtitle: "Ketika Kehadiran Dibaca Sebagai Cinta",
    desc: "Tentang dua orang yang berjalan dengan peta berbeda — di jalan yang sama — dan tidak pernah sempat membandingkannya.",
    readTime: "9 menit",
  },
];

function ArticleCard({ article, onNavigate }) {
  const [hovered, setHovered] = useState(false);

  return (
    <div
      style={cardWrapStyle(hovered)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() => onNavigate(article.path)}
    >
      <div style={cardMetaRowStyle}>
        <span style={numberStyle}>{article.number}</span>
        <span style={readTimeStyle}>{article.readTime}</span>
      </div>
      <h2 style={cardTitleStyle(hovered)}>{article.title}</h2>
      <p style={cardSubtitleStyle}>{article.subtitle}</p>
      <p style={cardDescStyle}>{article.desc}</p>
      <span style={readLinkStyle(hovered)}>
        Mulai membaca
        <svg
          width="13"
          height="13"
          viewBox="0 0 14 14"
          fill="none"
          style={{ marginLeft: "0.35rem" }}
        >
          <path
            d="M2.5 7H11.5M11.5 7L7.5 3M11.5 7L7.5 11"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    </div>
  );
}

export default function InnerDoor() {
  const navigate = useNavigate();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 60);
    return () => clearTimeout(t);
  }, []);

  return (
    <>
      <style>{css}</style>
      <div style={pageStyle(mounted)}>
        <div style={containerStyle}>
          <p style={overlineStyle}>Inner Door</p>
          <h1 style={heroTitleStyle}>Refleksi</h1>
          <hr style={dividerStyle} />
          <p style={introTextStyle}>
            Ini bukan bacaan untuk menenangkan dengan cara yang mudah. Ini bacaan untuk menemanimu
            jujur — pada dirimu sendiri, tentang hal-hal yang selama ini kamu titipkan di tempat
            yang tidak ada yang tahu lokasinya.
          </p>
          <div style={cardsContainerStyle}>
            {articles.map((article) => (
              <ArticleCard
                key={article.id}
                article={article}
                onNavigate={navigate}
              />
            ))}
          </div>
          <footer style={footerStyle}>
            <hr style={dividerStyle} />
            <p style={footerTextStyle}>
              Ruang untuk memahami dirimu sendiri — dengan sabar, tanpa menghakimi.
            </p>
          </footer>
        </div>
      </div>
    </>
  );
}

const css = `
  @import url('https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400;0,500;0,600;1,400;1,500&family=Inter:wght@300;400;500&display=swap');
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
`;

const pageStyle = (mounted) => ({
  minHeight: "100vh",
  background: "#fafaf8",
  fontFamily: "'Inter', 'Segoe UI', Arial, sans-serif",
  color: "#1a1a1a",
  opacity: mounted ? 1 : 0,
  transition: "opacity 0.5s ease",
});

const containerStyle = {
  maxWidth: "660px",
  margin: "0 auto",
  padding: "3.5rem 1.5rem 6rem",
};

const overlineStyle = {
  fontSize: "0.72rem",
  letterSpacing: "0.18em",
  textTransform: "uppercase",
  color: "#aaaaaa",
  fontFamily: "'Inter', sans-serif",
  fontWeight: 500,
  marginBottom: "0.75rem",
};

const heroTitleStyle = {
  fontFamily: "'Lora', serif",
  fontStyle: "italic",
  fontWeight: 600,
  fontSize: "2.2rem",
  color: "#111111",
  lineHeight: 1.2,
  marginBottom: "1.5rem",
};

const dividerStyle = {
  border: "none",
  borderTop: "1px solid #e4e4e0",
  marginBottom: "1.8rem",
};

const introTextStyle = {
  fontFamily: "'Lora', serif",
  fontWeight: 400,
  fontStyle: "italic",
  fontSize: "0.95rem",
  color: "#888888",
  lineHeight: 1.85,
  marginBottom: "2.8rem",
};

const cardsContainerStyle = {
  display: "flex",
  flexDirection: "column",
  borderTop: "1px solid #e4e4e0",
  marginBottom: "3.5rem",
};

const cardWrapStyle = (hovered) => ({
  padding: "2rem 0",
  borderBottom: "1px solid #e4e4e0",
  cursor: "pointer",
  opacity: hovered ? 0.75 : 1,
  transition: "opacity 0.2s ease",
});

const cardMetaRowStyle = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  marginBottom: "1rem",
};

const numberStyle = {
  fontSize: "0.68rem",
  fontFamily: "'Inter', sans-serif",
  fontWeight: 500,
  letterSpacing: "0.16em",
  color: "#bbbbbb",
};

const readTimeStyle = {
  fontSize: "0.68rem",
  fontFamily: "'Inter', sans-serif",
  fontWeight: 400,
  color: "#bbbbbb",
  letterSpacing: "0.05em",
};

const cardTitleStyle = (hovered) => ({
  fontFamily: "'Lora', serif",
  fontStyle: "italic",
  fontWeight: 600,
  fontSize: "1.3rem",
  color: hovered ? "#555555" : "#111111",
  lineHeight: 1.3,
  marginBottom: "0.3rem",
  transition: "color 0.2s ease",
});

const cardSubtitleStyle = {
  fontFamily: "'Lora', serif",
  fontStyle: "italic",
  fontWeight: 400,
  fontSize: "0.9rem",
  color: "#888888",
  marginBottom: "0.9rem",
};

const cardDescStyle = {
  fontFamily: "'Inter', sans-serif",
  fontWeight: 400,
  fontSize: "0.88rem",
  color: "#666666",
  lineHeight: 1.85,
  marginBottom: "1.2rem",
};

const readLinkStyle = (hovered) => ({
  display: "inline-flex",
  alignItems: "center",
  fontSize: "0.75rem",
  fontFamily: "'Inter', sans-serif",
  fontWeight: 500,
  color: hovered ? "#555555" : "#aaaaaa",
  letterSpacing: "0.04em",
  transition: "color 0.2s ease",
});

const footerStyle = {
  textAlign: "center",
};

const footerTextStyle = {
  fontFamily: "'Inter', sans-serif",
  fontWeight: 400,
  fontSize: "0.8rem",
  color: "#bbbbbb",
  letterSpacing: "0.04em",
  lineHeight: 1.9,
};