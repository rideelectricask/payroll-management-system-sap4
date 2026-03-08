import React, { useRef, useState } from "react";

const story = [
  {
    type: "opening",
    text: "Kamu membaca ini.",
  },
  {
    type: "opening",
    text: "Tapi siapa yang sebenarnya sedang bercerita?",
  },
  {
    type: "normal",
    text: "Ada seseorang yang pernah berdiri di depan pintu yang sudah tidak ada lagi — dan ia tidak ingat kapan pintunya hilang. Yang ia ingat hanya bahwa dulu ada sesuatu di sana. Sesuatu yang terasa seperti rumah.",
  },
  {
    type: "question",
    text: "Kamu pernah merasakan itu?\n\nBukan kehilangan yang besar. Hanya... sesuatu yang pelan-pelan tidak ada.",
  },
  {
    type: "poem",
    text: "kenapa kamu tidak mencariku\nsetelah semua itu\n\napakah semudah itu\nbagimu",
  },
  {
    type: "normal",
    text: "Puisi itu bukan milikku.\n\nIa muncul begitu saja ketika aku mulai menulis, dan aku membiarkannya — karena terasa seperti milik seseorang yang perlu didengar.",
  },
  {
    type: "label",
    text: "Tapi ini bukan tentang kamu.",
  },
  {
    type: "normal",
    text: "Ini tentang seseorang yang belajar bahwa diam lebih aman dari berbicara. Bukan karena pengecut — tapi karena ia sudah pernah mencoba berbicara sekali, dan hasilnya bukan yang ia harapkan.\n\nJadi ia simpan. Rapi. Tanpa suara.",
  },
  {
    type: "highlight",
    text: "Dan yang mengejutkan adalah: ia baik-baik saja.\n\nSangat baik-baik saja.\n\nTerlalu baik-baik saja untuk seseorang yang menyimpan sebanyak itu.",
  },
  {
    type: "question",
    text: "Kamu kenal seseorang seperti itu?\n\nAtau kamu sedang membaca deskripsi dirimu sendiri\ndan berpura-pura itu tentang orang lain?",
  },
  {
    type: "poem",
    text: "apakah kamu tidak merasa bersalah\nketika kita bertemu lagi\nseolah tidak ada yang terjadi\n\nseolah aku tidak pernah\nmenunggu",
  },
  {
    type: "normal",
    text: "Lagi-lagi puisi itu.\n\nDan aku mulai tidak nyaman. Bukan karena isinya aneh — tapi karena setiap kali aku mengetiknya, ada sesuatu yang terasa seperti bukan aku yang memilih kata-katanya.",
  },
  {
    type: "label",
    text: "Ini bagian yang membingungkan.",
  },
  {
    type: "normal",
    text: "Aku menulis ini sebagai cerita tentang seseorang yang lain.\n\nTapi semakin jauh aku menulis, semakin aku tidak yakin siapa \"seseorang\" itu. Karena setiap detail yang aku tuliskan — cara ia diam, cara ia menyimpan, cara ia tersenyum di waktu yang tepat — semuanya terasa terlalu spesifik untuk sekadar fiksi.",
  },
  {
    type: "highlight",
    text: "Dan kamu — yang membaca ini — sudah sampai sejauh ini.\n\nBukan tanpa alasan.\n\nAda sesuatu yang menahan kamu di sini. Dan aku tidak yakin itu aku yang menahannya.",
  },
  {
    type: "poem",
    text: "apakah kehadiranku\npernah terasa salah\nbagi kamu\n\napakah kamu lebih lega\nketika aku tidak ada",
  },
  {
    type: "question",
    text: "Siapa yang kamu bayangkan\nsaat membaca baris itu?\n\nJangan jawab terlalu cepat.",
  },
  {
    type: "normal",
    text: "Ada nama yang muncul, bukan?\nAtau situasi. Atau perasaan yang kamu pikir sudah kamu selesaikan.\n\nDan tiba-tiba ini bukan lagi tentang seseorang yang lain.\n\nAtau mungkin — dari tadi — memang tidak pernah.",
  },
  {
    type: "label",
    text: "Ini yang perlu kamu perhatikan.",
  },
  {
    type: "normal",
    text: "Cerita ini tidak menyebutkan namamu. Tidak mendeskripsikan hidupmu. Tidak tahu siapa kamu.\n\nTapi sesuatu di dalammu sudah mulai mengisi kekosongannya sendiri.\n\nDengan nama. Dengan wajah. Dengan momen yang seharusnya sudah lama kamu lupakan.",
  },
  {
    type: "highlight",
    text: "Itu bukan keajaiban tulisan ini.\n\nItu kamu.\n\nKamu yang membawa sesuatu ke dalam cerita ini — sesuatu yang selama ini tidak punya tempat untuk diletakkan.",
  },
  {
    type: "question",
    text: "Dan pertanyaannya bukan:\napakah ini ceritamu?\n\nPertanyaannya adalah:\nseberapa lama lagi kamu akan membacanya\nseolah itu bukan?",
  },
  {
    type: "poem",
    text: "aku tidak tahu\napakah kamu masih ingat\n\ntapi aku tahu\nbahwa ada bagian dari kamu\nyang tidak pernah benar-benar\nberhenti bertanya",
  },
  {
    type: "label",
    text: "Dan cerita ini belum selesai.",
  },
  {
    type: "normal",
    text: "Bukan karena aku belum menulis endingnya.\n\nTapi karena ending-nya ada di tempat yang tidak bisa aku jangkau dari sini.\n\nIa ada di suatu percakapan yang belum terjadi. Di suatu momen yang belum dipilih. Di suatu hari ketika seseorang akhirnya tidak lagi berpura-pura bahwa pertanyaan-pertanyaan itu tidak ada.",
  },
  {
    type: "question",
    text: "Dan aku tidak tahu apakah \"seseorang\" itu adalah tokoh cerita ini.\n\nAtau kamu.\n\nAtau kita sudah tidak bisa membedakannya sejak lama.",
  },
  {
    type: "poem",
    text: "mungkin kamu sudah tahu\njawaban dari semua ini\n\nmungkin kamu hanya\nbelum siap\nuntuk mengakui\nbahwa kamu tahu",
  },
];

export default function SilentWords() {
  const audioRef = useRef(null);
  const [started, setStarted] = useState(false);

  const handleStart = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = 0.7;
    audio.play().catch(() => {});
    setStarted(true);
  };

  return (
    <>
      <audio ref={audioRef} src="/multoXabout%20you.mpeg" preload="auto" loop style={{ display: "none" }} />
      <style>{globalStyle}</style>

      {!started ? (
        <div style={styles.splash}>
          <div style={styles.splashBox}>
            <p style={styles.splashEyebrow}>Inner Door</p>
            <p style={styles.splashTitle}>Silent Words</p>
            <p style={styles.splashSubtitle}>Ketika Kata-Kata Sulit Terucap</p>
            <p style={styles.splashDesc}>
              Tentang sesuatu yang kamu simpan — dan cerita yang tidak yakin siapa pemiliknya.
            </p>
            <p style={styles.splashMeta}>Bacaan 5 menit</p>
            <button style={styles.startBtn} onClick={handleStart}>
              ▶&nbsp;&nbsp;Mulai Membaca
            </button>
          </div>
        </div>
      ) : (
        <div style={styles.page}>
          <div style={styles.container}>
            <header style={styles.header}>
              <p style={styles.eyebrow}>Inner Door</p>
              <h1 style={styles.title}>Silent Words</h1>
              <p style={styles.titleSub}>Ketika Kata-Kata Sulit Terucap</p>
              <p style={styles.subtitle}>
                Tentang sesuatu yang kamu simpan — dan cerita yang tidak yakin siapa pemiliknya.
              </p>
              <hr style={styles.hr} />
            </header>

            <article style={styles.article}>
              {story.map((block, i) => {
                if (block.type === "poem") {
                  return (
                    <div key={i} style={styles.poemBlock}>
                      {block.text.split("\n").map((line, j) => (
                        <React.Fragment key={j}>
                          <span style={line === "" ? styles.poemBlank : styles.poemLine}>
                            {line === "" ? "\u00A0" : line}
                          </span>
                          <br />
                        </React.Fragment>
                      ))}
                    </div>
                  );
                }

                if (block.type === "opening") {
                  return (
                    <p key={i} style={styles.pOpening}>
                      {block.text}
                    </p>
                  );
                }

                let pStyle = { ...styles.p };
                if (block.type === "question") pStyle = { ...pStyle, ...styles.pQuestion };
                if (block.type === "highlight") pStyle = { ...pStyle, ...styles.pHighlight };
                if (block.type === "label") pStyle = { ...pStyle, ...styles.pLabel };

                return (
                  <p key={i} style={pStyle}>
                    {block.text.split("\n").map((line, j, arr) => (
                      <React.Fragment key={j}>
                        {line}
                        {j < arr.length - 1 && <br />}
                      </React.Fragment>
                    ))}
                  </p>
                );
              })}
            </article>

            <footer style={styles.footer}>
              <hr style={styles.hr} />
              <div style={styles.nextArticle}>
                <p style={styles.nextLabel}>Artikel berikutnya</p>
                <p style={styles.nextTitle}>
                  Love Paradox — Ketidakmampuan untuk memilih cinta, antara luka masa lalu dan pintu yang belum pernah dibuka.
                </p>
              </div>
              <p style={styles.footerText}>Inner Door. Ruang untuk memahami dirimu sendiri.</p>
            </footer>
          </div>
        </div>
      )}
    </>
  );
}

const globalStyle = `
  @import url('https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400;0,500;0,600;1,400;1,500&family=Inter:wght@300;400;500&display=swap');
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #fafaf8; }
`;

const styles = {
  splash: {
    minHeight: "100vh",
    background: "#fafaf8",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "2rem",
  },
  splashBox: {
    textAlign: "center",
    maxWidth: "480px",
  },
  splashEyebrow: {
    fontSize: "0.72rem",
    letterSpacing: "0.18em",
    textTransform: "uppercase",
    color: "#aaaaaa",
    marginBottom: "1rem",
    fontFamily: "'Inter', sans-serif",
    fontWeight: 500,
  },
  splashTitle: {
    fontSize: "2rem",
    fontWeight: 600,
    color: "#111111",
    marginBottom: "0.3rem",
    fontFamily: "'Lora', serif",
    fontStyle: "italic",
  },
  splashSubtitle: {
    fontSize: "1rem",
    color: "#666666",
    marginBottom: "1rem",
    fontFamily: "'Lora', serif",
    fontStyle: "italic",
  },
  splashDesc: {
    fontSize: "0.88rem",
    color: "#888888",
    marginBottom: "0.6rem",
    lineHeight: 1.8,
    fontFamily: "'Inter', sans-serif",
  },
  splashMeta: {
    fontSize: "0.75rem",
    color: "#bbbbbb",
    marginBottom: "2rem",
    fontFamily: "'Inter', sans-serif",
    letterSpacing: "0.05em",
  },
  startBtn: {
    padding: "0.75rem 2.2rem",
    fontSize: "0.9rem",
    fontFamily: "'Inter', sans-serif",
    fontWeight: 500,
    background: "#111111",
    color: "#ffffff",
    border: "none",
    borderRadius: "6px",
    cursor: "pointer",
    letterSpacing: "0.03em",
  },
  page: {
    minHeight: "100vh",
    background: "#fafaf8",
    color: "#1a1a1a",
  },
  container: {
    maxWidth: "660px",
    margin: "0 auto",
    padding: "3.5rem 1.5rem 6rem",
  },
  header: {
    marginBottom: "2.5rem",
  },
  eyebrow: {
    fontSize: "0.72rem",
    letterSpacing: "0.18em",
    textTransform: "uppercase",
    color: "#aaaaaa",
    marginBottom: "0.8rem",
    fontFamily: "'Inter', sans-serif",
    fontWeight: 500,
  },
  title: {
    fontSize: "2.2rem",
    fontWeight: 600,
    color: "#111111",
    lineHeight: 1.2,
    marginBottom: "0.25rem",
    fontFamily: "'Lora', serif",
    fontStyle: "italic",
  },
  titleSub: {
    fontSize: "1rem",
    color: "#888888",
    marginBottom: "0.6rem",
    fontFamily: "'Lora', serif",
    fontStyle: "italic",
  },
  subtitle: {
    fontSize: "0.88rem",
    color: "#999999",
    marginBottom: "1.5rem",
    lineHeight: 1.65,
    fontFamily: "'Inter', sans-serif",
  },
  hr: {
    border: "none",
    borderTop: "1px solid #e4e4e0",
  },
  article: {
    display: "flex",
    flexDirection: "column",
    gap: "1.5rem",
    marginTop: "2.2rem",
  },
  pOpening: {
    fontSize: "1.5rem",
    lineHeight: 1.4,
    color: "#111111",
    fontWeight: 600,
    fontFamily: "'Lora', serif",
    fontStyle: "italic",
    letterSpacing: "-0.01em",
  },
  p: {
    fontSize: "1.05rem",
    lineHeight: 2,
    color: "#2a2a2a",
    fontFamily: "'Lora', serif",
  },
  pQuestion: {
    fontSize: "1.05rem",
    lineHeight: 1.9,
    color: "#111111",
    fontWeight: 500,
    fontFamily: "'Lora', serif",
    fontStyle: "italic",
  },
  pHighlight: {
    fontSize: "1.02rem",
    lineHeight: 2,
    color: "#111111",
    borderLeft: "2px solid #c8c8c0",
    paddingLeft: "1.2rem",
    fontFamily: "'Lora', serif",
  },
  pLabel: {
    fontSize: "0.68rem",
    letterSpacing: "0.16em",
    textTransform: "uppercase",
    color: "#bbbbbb",
    marginBottom: "-0.5rem",
    fontFamily: "'Inter', sans-serif",
    fontWeight: 500,
  },
  poemBlock: {
    margin: "0.4rem 0",
    padding: "1.6rem 0 1.6rem 1.5rem",
    borderLeft: "1px solid #d8d5d0",
    fontFamily: "'Lora', serif",
    fontStyle: "italic",
    color: "#aaa8a2",
    lineHeight: 1,
  },
  poemLine: {
    display: "inline",
    fontSize: "0.94rem",
  },
  poemBlank: {
    display: "inline",
    fontSize: "0.45rem",
  },
  footer: {
    marginTop: "4rem",
  },
  nextArticle: {
    padding: "1.8rem 0",
    borderBottom: "1px solid #e4e4e0",
    marginBottom: "1.5rem",
  },
  nextLabel: {
    fontSize: "0.68rem",
    letterSpacing: "0.16em",
    textTransform: "uppercase",
    color: "#bbbbbb",
    fontFamily: "'Inter', sans-serif",
    fontWeight: 500,
    marginBottom: "0.6rem",
  },
  nextTitle: {
    fontSize: "1rem",
    color: "#333333",
    lineHeight: 1.65,
    fontFamily: "'Lora', serif",
    fontStyle: "italic",
    cursor: "pointer",
  },
  footerText: {
    fontSize: "0.8rem",
    color: "#bbbbbb",
    fontFamily: "'Inter', sans-serif",
    textAlign: "center",
    marginTop: "0.5rem",
  },
};