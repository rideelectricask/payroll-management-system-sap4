import React, { useRef, useState, useEffect } from "react";

const story = [
  {
    type: "normal",
    text: "Kamu sedang membaca ini.\n\nItu faktanya.\n\nTapi izinkan aku tanya satu hal kecil dulu.",
  },
  {
    type: "question",
    text: "Siapa yang memutuskan untuk mulai membaca?",
  },
  {
    type: "normal",
    text: "Jangan jawab dulu. Lanjut saja.",
  },
  {
    type: "normal",
    text: "Oke jadi begini.\n\nHari ini kamu bangun. Kamu bernapas. Kamu ada.\nTapi aku perlu kasih tahu sesuatu yang sedikit mengganggu:",
  },
  {
    type: "highlight",
    text: "Kamu tidak memilih untuk ada di sini.",
  },
  {
    type: "normal",
    text: "Di kalimat ini, maksudnya.\n\nMatamu sudah terlanjur jalan. Otakmu sudah terlanjur memproses. Dan sekarang sudah terlambat untuk pura-pura belum baca bagian ini.\n\nKarena kamu sudah di dalamnya.",
  },
  {
    type: "normal",
    text: "Selamat datang. Atau selamat tinggal. Aku belum tahu yang mana.",
  },
  {
    type: "label",
    text: "Sekarang lakukan sesuatu:",
  },
  {
    type: "normal",
    text: "Tarik napas.\n\nSungguh. Lakukan.",
  },
  {
    type: "normal",
    text: "Nah.\n\nKamu baru saja mengikuti perintah orang asing di dalam sebuah teks.\nTanpa tanya kenapa.\nTanpa ragu.\nLangsung.",
  },
  {
    type: "question",
    text: "Menarik, kan?",
  },
  {
    type: "normal",
    text: "Ada pertanyaan yang ingin aku lempar, tapi aku tidak akan kasih kamu waktu untuk menghindarinya:",
  },
  {
    type: "highlight",
    text: "Kapan terakhir kali kamu melakukan sesuatu yang benar-benar kamu inginkan?\n\nBukan karena diharapkan.\nBukan karena takut kalau tidak dilakukan.\nBukan karena sudah terlanjur jadi kebiasaan.",
  },
  {
    type: "normal",
    text: "Coba ingat.",
  },
  {
    type: "normal",
    text: "Susah ya?\n\nAtau justru kamu menemukan jawabannya, tapi langsung tidak percaya sama jawabanmu sendiri?",
  },
  {
    type: "question",
    text: "Itu juga menarik.",
  },
  {
    type: "normal",
    text: "Baiklah. Aku mau cerita tentang sebuah ruangan.\n\nRuangan ini tidak ada di rumahmu. Tidak ada di kantormu. Tidak ada di tempat yang bisa kamu tunjuk di peta.\n\nTapi kamu tahu ruangan ini ada.",
  },
  {
    type: "normal",
    text: "Kamu tahu karena ada satu perasaan.\nPerasaan yang muncul di momen-momen aneh.\nTengah malam.\nDi tengah percakapan yang seharusnya baik-baik saja.\nWaktu seseorang bilang \"kamu hebat\" dan kamu senyum, tapi ada sesuatu di dalam sana yang berbisik:",
  },
  {
    type: "highlight",
    text: "\"Kalau mereka tahu yang sebenarnya.\"",
  },
  {
    type: "normal",
    text: "Ruangan itu.\n\nDi sana.",
  },
  {
    type: "normal",
    text: "Kamu tidak masuk ke sana bukan karena tidak bisa.\n\nKamu tidak masuk karena kamu tahu, begitu kamu buka pintunya, kamu harus mengakui sesuatu yang sudah bertahun-tahun kamu simpan dengan sangat rapi.",
  },
  {
    type: "label",
    text: "Tapi ini bagian yang mulai terasa aneh:",
  },
  {
    type: "normal",
    text: "Aku baru saja mendeskripsikan ruangan yang tidak ada.\n\nDan kamu, tanpa sadar, sudah membayangkannya.",
  },
  {
    type: "question",
    text: "Kamu sudah masuk ke sana.\n\nKapan kamu masuk? Kamu tidak sadar, kan?",
  },
  {
    type: "normal",
    text: "Itulah yang selalu terjadi.\nKamu pikir kamu yang mengontrol ke mana pikiranmu pergi.\nPadahal sudah sejak tadi kamu mengikuti sesuatu.\nEntah itu aku, entah itu dirimu sendiri, entah itu sesuatu yang jauh lebih lama dari keduanya.",
  },
  {
    type: "normal",
    text: "Sekarang aku mau jujur.\n\nIni bukan cerita tentang ruangan.\n\nIni cerita tentang cara kamu memutuskan.\n\nAtau lebih tepatnya, cara kamu merasa bahwa kamu memutuskan.",
  },
  {
    type: "normal",
    text: "Karena ada dua versi dari setiap keputusan yang pernah kamu buat:\n\nVersi yang kamu ceritakan ke orang lain.\nDan versi yang terjadi sebenarnya.",
  },
  {
    type: "normal",
    text: "Versi pertama terdengar logis. Terdengar dewasa. Terdengar seperti seseorang yang tahu apa yang mereka lakukan.\n\nVersi kedua?",
  },
  {
    type: "highlight",
    text: "Versi kedua dimulai dari rasa takut yang tidak pernah kamu sebut rasa takut.\n\nKamu menyebutnya hati-hati.\nKamu menyebutnya realistis.\nKamu menyebutnya sudah belajar dari pengalaman.",
  },
  {
    type: "normal",
    text: "Tapi di bawah semua kata-kata itu, ada anak kecil yang waktu itu tidak dipilih.\nAtau pernah dipilih lalu ditinggalkan.\nAtau belajar bahwa menjadi terlalu banyak itu berbahaya.",
  },
  {
    type: "normal",
    text: "Dan anak itu tidak pernah pergi.\n\nDia hanya ganti baju. Jadi kamu yang sekarang.",
  },
  {
    type: "label",
    text: "Stop sebentar:",
  },
  {
    type: "normal",
    text: "Aku perlu kamu perhatikan sesuatu.\n\nAda rasa tidak nyaman yang mungkin sedang muncul sekarang.\nSedikit sesak.\nSedikit defensif.\nMungkin kamu sudah berpikir: \"Ini tidak berlaku buat aku.\"",
  },
  {
    type: "question",
    text: "Perhatikan reaksi itu.\n\nBukan isinya, tapi kecepatannya.\n\nKenapa otak langsung ingin menolak?",
  },
  {
    type: "normal",
    text: "Karena otak punya satu pekerjaan utama yang sering kita salah sangka sebagai berpikir.\n\nPadahal sebenarnya adalah melindungi.",
  },
  {
    type: "highlight",
    text: "Melindungi dari kenyataan bahwa beberapa keputusan terbesar dalam hidupmu, pekerjaan, hubungan, cara kamu memperlakukan dirimu sendiri, mungkin bukan lahir dari siapa kamu.\n\nTapi dari siapa kamu pernah terluka.",
  },
  {
    type: "label",
    text: "Dan sekarang kita sampai di bagian yang paling mengganggu:",
  },
  {
    type: "normal",
    text: "Kalau itu benar, kalau keputusan-keputusan itu bukan benar-benar milikmu,",
  },
  {
    type: "question",
    text: "Lalu pencapaianmu itu milik siapa?\n\nKerja kerasmu itu untuk siapa?\n\nOrang-orang yang kamu jaga dengan sangat hati-hati, kamu menjaga mereka karena kamu mencintai mereka? Atau karena kamu tidak bisa menanggung rasanya kalau mereka pergi?",
  },
  {
    type: "normal",
    text: "Diam.\n\nJangan jawab dulu.\n\nBiarkan pertanyaan itu duduk di dalam dada.",
  },
  {
    type: "normal",
    text: "Karena inilah paradoksnya, dan ini yang akan membuatmu sedikit pusing:\n\nKalau kamu menjawab \"tidak, aku memang tulus\", kamu mungkin benar. Atau kamu mungkin sedang membela diri.",
  },
  {
    type: "normal",
    text: "Kalau kamu menjawab \"iya, mungkin karena takut\", kamu mungkin jujur. Atau kamu mungkin terlalu keras pada dirimu sendiri.",
  },
  {
    type: "highlight",
    text: "Kedua jawaban itu bisa benar sekaligus.\nKedua jawaban itu bisa salah sekaligus.\n\nDan kamu tidak bisa tahu yang mana karena kamu sedang menggunakan alat yang sama yang mungkin sudah bengkok sejak lama.\n\nYaitu cara kamu berpikir tentang dirimu sendiri.",
  },
  {
    type: "question",
    text: "Kamu tidak bisa memeriksa kacamata dengan kacamata yang sama.",
  },
  {
    type: "normal",
    text: "Sekarang aku mau kamu perhatikan hal terakhir.\n\nKamu sudah baca sampai sini.\n\nArtinya ada sesuatu yang menahan kamu.\n\nBukan aku.\n\nBukan tulisannya.",
  },
  {
    type: "normal",
    text: "Tapi sesuatu di dalam kamu yang merasa, ada yang perlu aku dengar di sini.",
  },
  {
    type: "highlight",
    text: "Pertanyaannya bukan apa yang perlu kamu dengar.\n\nPertanyaannya adalah:\n\nSiapa di dalam dirimu yang tahu bahwa kamu butuh mendengarnya?",
  },
  {
    type: "normal",
    text: "Apakah itu kamu yang hari ini, yang percaya diri, yang sudah dewasa, yang sudah banyak belajar?\n\nAtau seseorang yang jauh lebih lama dari itu.\nYang masih menunggu.\nYang masih berharap seseorang akhirnya mengerti.",
  },
  {
    type: "normal",
    text: "Aku tidak akan kasih kesimpulan.\n\nKarena kesimpulan akan membuat kamu menutup ini dan lanjut ke hal berikutnya.\n\nDan kamu sudah terlalu sering melakukan itu. Menutup sesuatu sebelum selesai, pindah sebelum benar-benar tiba, buru-buru baik-baik sebelum sempat benar-benar merasakan yang buruk.",
  },
  {
    type: "normal",
    text: "Jadi biarkan saja ini menggantung.\n\nBiarkan sedikit tidak nyaman.\n\nBiarkan pertanyaan-pertanyaan itu duduk di sebelahmu hari ini.\n\nKamu tidak harus menjawabnya.",
  },
  {
    type: "highlight",
    text: "Kamu hanya perlu jujur pada satu hal kecil.\n\nBahwa kamu tahu pintunya ada.",
  },
  {
    type: "normal",
    text: "Dan kalau malam ini, di tengah keheningan, tiba-tiba muncul satu nama, satu wajah, satu momen yang kamu pikir sudah kamu lupakan,\n\nitu bukan kebetulan.",
  },
  {
    type: "normal",
    text: "Itu bukan karena tulisan ini ajaib.\n\nItu karena kamu, tanpa aku minta, tanpa kamu sadari,",
  },
  {
    type: "question",
    text: "sudah mulai membuka pintunya sendiri.\n\nDari tadi.",
  },
];

export default function TheRoom() {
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
            <p style={styles.splashTitle}>The Room</p>
            <p style={styles.splashSubtitle}>Ruangan Yang Tidak Pernah Kamu Tinggalkan</p>
            <p style={styles.splashDesc}>Sebuah perjalanan ke dalam diri.</p>
            <p style={styles.splashMeta}>Bacaan 8 menit</p>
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
              <h1 style={styles.title}>The Room</h1>
              <p style={styles.titleSub}>Ruangan Yang Tidak Pernah Kamu Tinggalkan</p>
              <p style={styles.subtitle}>Sebuah perjalanan ke dalam diri.</p>
              <hr style={styles.hr} />
            </header>

            <article style={styles.article}>
              {story.map((block, i) => {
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
              <p style={styles.footerText}>
                Inner Door. Ruang untuk memahami dirimu sendiri.
              </p>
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
    fontFamily: "'Inter', 'Segoe UI', Arial, sans-serif",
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
    lineHeight: 1.2,
    fontStyle: "italic",
  },
  splashSubtitle: {
    fontSize: "1rem",
    fontWeight: 400,
    color: "#666666",
    marginBottom: "1rem",
    fontFamily: "'Lora', serif",
    fontStyle: "italic",
  },
  splashDesc: {
    fontSize: "0.88rem",
    color: "#888888",
    marginBottom: "0.6rem",
    lineHeight: 1.75,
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
    fontFamily: "'Inter', 'Segoe UI', Arial, sans-serif",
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
    fontWeight: 400,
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
    gap: "1.6rem",
    marginTop: "2.2rem",
  },
  p: {
    fontSize: "1.05rem",
    lineHeight: 2,
    color: "#2a2a2a",
    fontWeight: 400,
    fontFamily: "'Lora', serif",
  },
  pQuestion: {
    fontSize: "1.05rem",
    lineHeight: 2,
    color: "#111111",
    fontWeight: 500,
    fontFamily: "'Lora', serif",
    fontStyle: "italic",
  },
  pHighlight: {
    fontSize: "1.02rem",
    lineHeight: 2,
    fontWeight: 400,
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
    marginBottom: "-0.6rem",
    fontFamily: "'Inter', sans-serif",
    fontWeight: 500,
  },
  footer: {
    marginTop: "3.5rem",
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