import React, { useRef, useState } from "react";

const gateSteps = [
  {
    id: "why",
    type: "question",
    heading: "Sebelum kamu lanjut —",
    body: "Kenapa kamu memilih untuk membaca\nParadoks Cinta?",
    options: [
      { label: "Aku sedang merasakan sesuatu yang tidak bisa aku jelaskan", value: "a" },
      { label: "Ada seseorang yang ada di pikiranku", value: "b" },
      { label: "Aku ingin tahu apakah ini tentang aku", value: "c" },
      { label: "Aku tidak tahu. Aku hanya klik.", value: "d" },
    ],
  },
  {
    id: "eyes",
    type: "breath",
    heading: "Sekarang tutup matamu.",
    body: 'Sebentar saja.\n\nDan dalam keheningan itu — sebelum kamu membaca satu kata pun — coba jelaskan dalam pikiranmu sendiri:\n\nApa yang kamu maksud dengan\n“ketidakmampuan untuk memilih cinta”?\n\nJangan pikirkan terlalu keras.\nBiarkan yang pertama datang, datang.',
    cta: "Aku sudah. Lanjutkan.",
  },
];

const story = [
  {
    type: "opening",
    text: "Ada seseorang yang berdiri di depan sesuatu yang baik.",
  },
  {
    type: "opening",
    text: "Dan tidak bergerak.",
  },
  {
    type: "normal",
    text: "Aku akan cerita tentang dia.\n\nTapi aku perlu jujur dulu — aku sudah tiga kali mencoba memberi nama pada tokoh ini. Dan setiap kali aku hampir mengetiknya, ada sesuatu yang menghentikanku.\n\nSeperti nama itu terlalu dekat dengan seseorang yang nyata.",
  },
  {
    type: "question",
    text: "Kamu tahu perasaan itu?\n\nKetika kamu mau menyebut sesuatu dengan namanya — tapi ada yang menahan, karena begitu kamu sebut, kamu tidak bisa pura-pura tidak tahu lagi.",
  },
  {
    type: "poem",
    text: "aku tidak takut padamu\n\naku takut pada diriku\nyang akan hancur\njika ternyata kamu\nbukan yang aku kira",
  },
  {
    type: "normal",
    text: "Puisi itu datang sebelum aku siap.\n\nDan aku biarkan — karena terasa seperti milik seseorang yang sudah lama ingin mengucapkannya tapi tidak pernah menemukan waktu yang tepat.\n\nMungkin itu milikmu juga.",
  },
  {
    type: "label",
    text: "Namanya Layla.",
  },
  {
    type: "normal",
    text: "Ia bukan tokoh dari buku.\n\nIa adalah seseorang yang mungkin pernah duduk di kursi yang sama denganmu. Memesan kopi yang sama. Menatap layar ponsel dengan ekspresi yang sama — ekspresi seseorang yang sedang berpura-pura sibuk agar tidak terlihat menunggu.",
  },
  {
    type: "normal",
    text: "Layla mencintai seseorang selama tujuh tahun.\n\nBukan cinta yang pasif. Bukan cinta yang diam-diam.\n\nCinta yang aktif — yang setiap harinya memilih untuk tetap percaya, tetap hadir, tetap memberi bahkan ketika tidak ada jaminan bahwa itu akan dikembalikan.",
  },
  {
    type: "highlight",
    text: "Dan di tahun ketujuh, orang itu pergi.\n\nTanpa perang. Tanpa pengkhianatan besar. Tanpa adegan dramatis yang setidaknya memberi alasan yang layak untuk dipegang.\n\nHanya pergi.\n\nSeperti api yang tidak padam — hanya kehabisan bahan bakar.",
  },
  {
    type: "question",
    text: "Kamu pernah merasakan itu?\n\nBukan kehilangan yang meledak —\ntapi yang pelan, yang tidak ada titik pastinya,\nyang bahkan tidak bisa kamu ceritakan ke orang lain\nkarena tidak ada drama yang cukup untuk dijadikan alasan.",
  },
  {
    type: "poem",
    text: "yang paling menyakitkan\nbukan kepergian itu sendiri\n\ntapi kenyataan bahwa\nsetelah semua yang kamu beri\nternyata tidak ada\nyang cukup untuk membuat\nseseorang memilih untuk tetap",
  },
  {
    type: "label",
    text: "Ada seorang guru tua di tepi padang pasir.",
  },
  {
    type: "normal",
    text: "Setiap pagi ia duduk di depan pintu rumahnya — bukan untuk menunggu tamu, tapi untuk mengamati orang yang lewat.\n\nSuatu hari seorang murid bertanya: \"Kenapa begitu banyak orang menginginkan cinta, tapi begitu sedikit yang benar-benar memilihnya?\"\n\nSang guru menunjuk seorang perempuan yang berjalan cepat di kejauhan.",
  },
  {
    type: "normal",
    text: "\"Lihat dia,\" katanya. \"Ia menginginkan rumah. Tapi setiap kali ada yang menawarkan pintu, ia mempercepat langkahnya.\"\n\n\"Kenapa?\"\n\n\"Karena rumah berarti menetap. Dan menetap berarti bisa kehilangan tempat yang kamu sebut rumah.\"\n\nMurid itu terdiam.\n\n\"Cinta,\" lanjut sang guru, \"adalah kebebasan terbesar yang pernah ada. Dan kebebasan yang terlalu besar, bagi hati yang belum belajar aman — adalah pisau yang belum tahu cara dipegang.\"",
  },
  {
    type: "question",
    text: "Kamu kenal cara berpikir seperti itu?\n\nAtau kamu sedang membaca deskripsi dirimu sendiri\ndan berpura-pura itu tentang Layla?",
  },
  {
    type: "label",
    text: "Layla tidak menangis lama.",
  },
  {
    type: "normal",
    text: "Yang mengejutkan justru bukan kesedihannya — tapi kecepatannya pulih.\n\nIa bangkit. Bekerja. Tertawa di tempat yang tepat dan diam di tempat yang tepat.\n\nDan tidak ada yang tahu bahwa di dalam sana, ia sedang membangun sesuatu yang jauh lebih permanen dari kesedihan:\n\nSebuah sistem.",
  },
  {
    type: "highlight",
    text: "Sistem yang berkata: jangan terlalu dalam.\nSistem yang berkata: perhatikan pintu keluar sebelum masuk.\nSistem yang berkata: jika mereka terlalu baik, mereka pasti sedang menyembunyikan sesuatu.\n\nIa tidak menyebutnya ketakutan.\n\nIa menyebutnya sudah belajar dari pengalaman.",
  },
  {
    type: "label",
    text: "Tiga tahun kemudian, ada seseorang.",
  },
  {
    type: "normal",
    text: "Layla tidak mencarinya.\n\nIa datang dengan cara yang tidak bisa ditolak — karena tidak terasa seperti ancaman. Perlahan, konsisten, tidak memaksa. Ia mendengarkan dengan cara yang berbeda. Bukan mendengarkan untuk menjawab. Tapi untuk memahami.\n\nDan ada sesuatu yang sangat berbahaya dari seseorang yang benar-benar ingin memahami — ia membuat bagian dari dirimu yang selama ini kamu simpan dengan rapi mulai percaya bahwa mungkin, kali ini, aman untuk keluar.",
  },
  {
    type: "normal",
    text: "Layla merasakannya.\n\nDengan cara jantungnya berdetak sedikit berbeda setiap kali namanya muncul di layar. Dengan cara ia menata kata-katanya lebih hati-hati sebelum berbicara kepadanya.\n\nDan kemudian — seperti yang selalu terjadi — muncul sesuatu yang tidak diundang.",
  },
  {
    type: "question",
    text: "Bukan keraguan tentang orang itu.\n\nTapi keraguan tentang dirinya sendiri.",
  },
  {
    type: "poem",
    text: "kamu datang dengan cara\nyang tidak bisa aku tolak\n\ndan itu yang membuatku\ntidak bergerak\n\nkarena hal-hal yang tidak bisa ditolak\nbiasanya yang paling\nmengubah segalanya",
  },
  {
    type: "normal",
    text: "Sistem itu aktif kembali.\n\nBukan dengan bunyi keras. Tapi dengan bisikan yang terasa seperti akal sehat:\n\n\"Kamu sudah pernah merasakan ini sebelumnya.\"\n\"Kamu tahu bagaimana akhirnya.\"\n\"Kamu sudah pulih. Kenapa mau memulai lagi?\"\n\nDan Layla berdiri di sana. Di depan seseorang yang tidak melakukan apa-apa yang salah. Yang tidak memberi alasan apapun untuk ditakuti.\n\nTapi tetap tidak bergerak.",
  },
  {
    type: "label",
    text: "Ini yang oleh Kierkegaard disebut pusing karena bebas.",
  },
  {
    type: "normal",
    text: "Bukan pusing karena terlalu banyak pilihan.\n\nTapi pusing karena memilih berarti melepaskan semua kemungkinan lain — termasuk kemungkinan bahwa kamu tidak akan terluka.\n\nSelama Layla diam, semua pintu masih terbuka. Seseorang yang mungkin mencintainya. Masa depan yang belum terjadi sehingga belum bisa mengecewakan.\n\nMemilih berarti menutup semua itu kecuali satu.\n\nDan satu pintu, bagi seseorang yang pernah kehilangan satu-satunya pintu yang ia percaya, terasa seperti taruhan yang tidak punya cadangan.",
  },
  {
    type: "highlight",
    text: "Ada malam ketika Layla bertanya kepada dirinya sendiri:\n\nApa yang sebenarnya aku takuti?\n\nBukan orangnya. Bukan perasaannya.\n\nYang ia takuti adalah versi dirinya yang akan ia jadi jika ia memilih — dan ternyata salah lagi.",
  },
  {
    type: "label",
    text: "Ini bagian yang membuatku berhenti menulis.",
  },
  {
    type: "normal",
    text: "Karena aku mengetik nama Layla — dan tiba-tiba aku tidak yakin ini tentang dia.\n\nSetiap detail yang aku tuliskan — cara ia diam, cara ia menyimpan, cara ia tersenyum di waktu yang tepat — semuanya terasa terlalu spesifik untuk sekadar fiksi.\n\nDan kamu yang membaca sampai sini, mungkin merasakan hal yang sama.",
  },
  {
    type: "highlight",
    text: "Bukan karena cerita ini tentang kamu.\n\nTapi karena kamu membawa dirimu ke dalamnya.\n\nNama yang tidak aku sebut — kamu isi sendiri.\nWajah yang tidak aku deskripsikan — kamu bayangkan sendiri.\nPerasaan yang hanya aku singgung — kamu lengkapi sendiri.",
  },
  {
    type: "poem",
    text: "ia tidak takut airnya\nia tidak takut buahnya\n\nia takut pada momen\nketika ia berhasil menyentuh\ndan ternyata rasanya\ntidak seperti yang ia bayangkan\n\nkarena selama ini\nbayangan itu adalah satu-satunya\nmiliknya yang tidak bisa diambil",
  },
  {
    type: "label",
    text: "Rumi berkata bahwa luka adalah tempat cahaya masuk.",
  },
  {
    type: "normal",
    text: "Bukan karena sakit itu indah. Tapi karena luka membuat celah — dan celah adalah satu-satunya tempat di mana sesuatu yang baru bisa masuk ke dalam diri yang sebelumnya tertutup rapat.\n\nTapi Rumi tidak bilang cahaya masuk dengan sendirinya.\n\nIa masuk ketika seseorang memilih untuk tidak menutup lukanya terlalu cepat. Ketika seseorang berani duduk bersama sakitnya dan bertanya: luka ini melindungiku dari apa? Dan apakah yang dilindunginya masih perlu dilindungi?",
  },
  {
    type: "highlight",
    text: "Ada ayat yang diam-diam paling berat dibaca Layla:\n\nDan di antara tanda-tanda kekuasaan-Nya — Dia menciptakan untukmu pasangan, supaya kamu cenderung dan merasa tentram kepadanya.\n\nIa hafal ayat itu sejak kecil.\n\nTapi malam itu, ia membacanya dengan pertanyaan yang berbeda:\n\nMengapa aku masih belum percaya bahwa ketentraman itu mungkin untukku?",
  },
  {
    type: "question",
    text: "Dan pertanyaan itu bukan tentang orangnya.\n\nItu tentang apakah ia percaya\nbahwa ia layak untuk menerimanya.\n\nApakah kamu pernah bertanya hal yang sama?",
  },
  {
    type: "poem",
    text: "mungkin paradoksnya bukan\nbahwa kamu tidak bisa memilih\n\nmungkin paradoksnya adalah\nbahwa kamu sudah memilih\njauh sebelum kamu sadar\n\ndan sekarang kamu tidak tahu\napakah pilihan itu\nmasih berlaku",
  },
  {
    type: "label",
    text: "Murid itu kembali kepada sang guru.",
  },
  {
    type: "normal",
    text: "\"Guru, bagaimana seseorang belajar memegang pisau itu tanpa terluka?\"\n\nSang guru menatapnya lama.\n\n\"Dengan mengakui bahwa selama ini ia bukan tidak mau memegang. Ia hanya takut terluka. Dan takut terluka bukan kelemahan — itu tanda bahwa ia pernah sungguh-sungguh.\"\n\n\"Lalu?\"\n\n\"Lalu ia belajar bahwa luka bukan akhir. Luka adalah awal dari sesuatu yang lebih kuat dari yang belum pernah terluka.\"",
  },
  {
    type: "normal",
    text: "Layla masih berdiri di ambang pintu itu.\n\nIa belum membukanya.\nIa belum meninggalkannya.\n\nTapi untuk pertama kalinya dalam waktu yang sangat lama — tangannya menyentuh gagangnya.\n\nDan ia tidak langsung menarik tangannya kembali.",
  },
  {
    type: "question",
    text: "Aku tidak tahu apakah yang berdiri di sana itu Layla.\n\nAtau kamu.\n\nAtau kita sudah tidak bisa membedakannya sejak tadi.",
  },
  {
    type: "poem",
    text: "mungkin kamu sudah tahu\napa yang kamu inginkan\n\nmungkin yang belum kamu tahu\nadalah apakah kamu\ndiizinkan untuk menginginkannya\n\ndan jawabannya\nsudah lama ada\nhanya kamu yang belum\nmau mendengarnya",
  },
];

const responseMap = {
  a: "Sesuatu yang tidak bisa dijelaskan biasanya adalah sesuatu yang paling nyata.",
  b: "Ada seseorang di pikiranmu. Cerita ini mungkin akan terasa lebih dekat dari yang kamu harapkan.",
  c: "Kamu akan tahu jawabannya sebelum cerita ini selesai.",
  d: "Tidak ada yang benar-benar hanya klik. Ada yang membawamu ke sini.",
};

export default function LoveParadox() {
  const audioRef = useRef(null);
  const [phase, setPhase] = useState("splash");
  const [gateStep, setGateStep] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState(null);
  const [showResponse, setShowResponse] = useState(false);

  const handleStart = () => {
    const audio = audioRef.current;
    if (audio) {
      audio.volume = 0.7;
      audio.play().catch(() => {});
    }
    setPhase("gate");
  };

  const handleOption = (value) => {
    setSelectedAnswer(value);
    setShowResponse(true);
  };

  const handleNextGate = () => {
    if (gateStep < gateSteps.length - 1) {
      setGateStep(gateStep + 1);
      setShowResponse(false);
      setSelectedAnswer(null);
    } else {
      setPhase("story");
    }
  };

  const currentGate = gateSteps[gateStep];

  return (
    <>
      <audio ref={audioRef} src="/multoXabout%20you.mpeg" preload="auto" loop style={{ display: "none" }} />
      <style>{globalStyle}</style>

      {phase === "splash" && (
        <div style={styles.splash}>
          <div style={styles.splashBox}>
            <p style={styles.splashEyebrow}>Inner Door</p>
            <p style={styles.splashTitle}>Love Paradox</p>
            <p style={styles.splashSubtitle}>Ketidakmampuan untuk Memilih Cinta</p>
            <p style={styles.splashDesc}>
              Tentang seseorang yang berdiri di ambang sesuatu yang baik — dan tidak bisa bergerak.
            </p>
            <p style={styles.splashMeta}>Bacaan 8 menit</p>
            <button style={styles.startBtn} onClick={handleStart}>
              ▶&nbsp;&nbsp;Mulai Membaca
            </button>
          </div>
        </div>
      )}

      {phase === "gate" && (
        <div style={styles.gatePage}>
          <div style={styles.gateBox}>
            <p style={styles.gateEyebrow}>Inner Door — Love Paradox</p>

            {currentGate.type === "question" && (
              <>
                <p style={styles.gateHeading}>{currentGate.heading}</p>
                <p style={styles.gateBody}>
                  {currentGate.body.split("\n").map((line, i, arr) => (
                    <React.Fragment key={i}>
                      {line}
                      {i < arr.length - 1 && <br />}
                    </React.Fragment>
                  ))}
                </p>
                <div style={styles.optionList}>
                  {currentGate.options.map((opt) => (
                    <button
                      key={opt.value}
                      style={styles.optionBtn(selectedAnswer === opt.value)}
                      onClick={() => handleOption(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {showResponse && (
                  <div style={styles.responseBox}>
                    <p style={styles.responseText}>{responseMap[selectedAnswer]}</p>
                    <button style={styles.continueBtn} onClick={handleNextGate}>
                      Lanjutkan →
                    </button>
                  </div>
                )}
              </>
            )}

            {currentGate.type === "breath" && (
              <>
                <p style={styles.gateHeading}>{currentGate.heading}</p>
                <p style={styles.gateBody}>
                  {currentGate.body.split("\n").map((line, i, arr) => (
                    <React.Fragment key={i}>
                      {line}
                      {i < arr.length - 1 && <br />}
                    </React.Fragment>
                  ))}
                </p>
                <button style={styles.continueBtn} onClick={handleNextGate}>
                  {currentGate.cta}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {phase === "story" && (
        <div style={styles.page}>
          <div style={styles.container}>
            <header style={styles.header}>
              <p style={styles.eyebrow}>Inner Door</p>
              <h1 style={styles.title}>Love Paradox</h1>
              <p style={styles.titleSub}>Ketidakmampuan untuk Memilih Cinta</p>
              <p style={styles.subtitle}>
                Tentang seseorang yang berdiri di ambang sesuatu yang baik — dan tidak bisa bergerak.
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
                  Silent Words — Tentang sesuatu yang kamu simpan, dan cerita yang tidak yakin siapa pemiliknya.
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
    fontFamily: "'Inter', sans-serif",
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
  gatePage: {
    minHeight: "100vh",
    background: "#fafaf8",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontFamily: "'Inter', sans-serif",
    padding: "2rem",
  },
  gateBox: {
    maxWidth: "520px",
    width: "100%",
  },
  gateEyebrow: {
    fontSize: "0.68rem",
    letterSpacing: "0.18em",
    textTransform: "uppercase",
    color: "#bbbbbb",
    fontFamily: "'Inter', sans-serif",
    fontWeight: 500,
    marginBottom: "2rem",
  },
  gateHeading: {
    fontSize: "1.5rem",
    fontFamily: "'Lora', serif",
    fontStyle: "italic",
    fontWeight: 600,
    color: "#111111",
    lineHeight: 1.3,
    marginBottom: "1.2rem",
  },
  gateBody: {
    fontSize: "1rem",
    fontFamily: "'Lora', serif",
    fontStyle: "italic",
    color: "#555555",
    lineHeight: 1.9,
    marginBottom: "2rem",
  },
  optionList: {
    display: "flex",
    flexDirection: "column",
    gap: "0.75rem",
    marginBottom: "1.5rem",
  },
  optionBtn: (selected) => ({
    padding: "1rem 1.2rem",
    fontSize: "0.9rem",
    fontFamily: "'Inter', sans-serif",
    fontWeight: 400,
    color: selected ? "#111111" : "#555555",
    background: selected ? "#f0efeb" : "transparent",
    border: `1px solid ${selected ? "#c8c8c0" : "#e4e4e0"}`,
    borderRadius: "6px",
    cursor: "pointer",
    textAlign: "left",
    lineHeight: 1.5,
    transition: "all 0.2s ease",
  }),
  responseBox: {
    borderTop: "1px solid #e4e4e0",
    paddingTop: "1.5rem",
    marginTop: "0.5rem",
  },
  responseText: {
    fontSize: "0.95rem",
    fontFamily: "'Lora', serif",
    fontStyle: "italic",
    color: "#888888",
    lineHeight: 1.8,
    marginBottom: "1.5rem",
  },
  continueBtn: {
    fontSize: "0.82rem",
    fontFamily: "'Inter', sans-serif",
    fontWeight: 500,
    color: "#111111",
    background: "transparent",
    border: "none",
    cursor: "pointer",
    letterSpacing: "0.06em",
    padding: 0,
    textTransform: "uppercase",
  },
  page: {
    minHeight: "100vh",
    background: "#fafaf8",
    fontFamily: "'Inter', sans-serif",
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
  poemBlock: {
    margin: "0.2rem 0",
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
    letterSpacing: "0.01em",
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