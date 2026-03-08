import { useState, useEffect, useRef } from "react";

const ROLES = {
  kael: {
    color: "#c4a882",
    accent: "#e8ddd0",
    emotion: "hangat — tapi tanpa tahu beratnya",
  },
  sena: {
    color: "#8faab8",
    accent: "#d4e4ee",
    emotion: "berani — tapi terluka oleh kejujuran",
  },
  ari: {
    color: "#a896b8",
    accent: "#e0d8ee",
    emotion: "diam — tapi penuh di dalam",
  },
};

const gateQuestions = [
  {
    id: "presence",
    text: "Ketika kamu menyukai seseorang, apa yang paling sering kamu lakukan?",
    options: [
      { label: "Aku hadir sepenuhnya — tanpa berpikir terlalu jauh.", value: "k", role: "kael" },
      { label: "Aku menyimpan perasaan itu sampai aku yakin untuk berkata.", value: "s", role: "sena" },
      { label: "Aku membaca setiap tanda kecil dari caranya hadir.", value: "a", role: "ari" },
    ],
  },
  {
    id: "signal",
    text: "Seseorang memberimu perhatian yang terasa lebih dari biasa. Kamu —",
    options: [
      { label: "Tidak terlalu memikirkannya. Itu cara aku dengan semua orang.", value: "k", role: "kael" },
      { label: "Merasakannya, lalu akhirnya memutuskan untuk jujur.", value: "s", role: "sena" },
      { label: "Menyimpannya. Membiarkannya tumbuh dalam diam.", value: "a", role: "ari" },
    ],
  },
  {
    id: "silence",
    text: "Keheningan dalam sebuah hubungan terasa seperti —",
    options: [
      { label: "Kedekatan yang alami. Tidak perlu diisi.", value: "k", role: "kael" },
      { label: "Sesuatu yang harus diputuskan — dengan kata.", value: "s", role: "sena" },
      { label: "Ruang di mana aku menyimpan semua yang tidak aku katakan.", value: "a", role: "ari" },
    ],
  },
];

const storyByRole = {
  kael: [
    {
      type: "immersion",
      text: "Kamu tidak tahu caramu hadir terasa berbeda bagi mereka.",
    },
    {
      type: "immersion",
      text: "Bagi kamu, itu hanya cara kamu ada di dunia.",
    },
    {
      type: "normal",
      text: "Kamu mengingat pesanan kopi seseorang tanpa mereka minta.\nKamu membalas pesan di momen yang tepat — bukan karena strategi, tapi karena itu memang kamu.\nKamu datang lebih awal. Kamu mendengar lebih dalam.\n\nDan kamu tidak pernah berpikir bahwa semua itu bisa dibaca sebagai sesuatu yang lebih.",
    },
    {
      type: "poem",
      text: "kamu memberikan dirimu\ndengan cara yang sama\nkepada semua orang\n\nkamu tidak tahu\nbahwa bagi sebagian dari mereka\nitu terasa seperti\npilihan",
    },
    {
      type: "normal",
      text: "Ada dua orang yang menerima kehadiranmu.\n\nSena — yang suatu malam mengirim pesan:\n\"Aku mau jujur tentang sesuatu. Boleh?\"\n\nDan kamu membalas dalam dua menit: \"Boleh. Selalu.\"\n\nKamu tidak tahu pesan apa yang akan datang. Kamu hanya menjawab dengan cara yang kamu selalu lakukan.",
    },
    {
      type: "highlight",
      text: "Sena mengirim tiga kalimat.\n\nTiga kalimat yang sudah ia simpan berbulan-bulan.\n\nDan kamu membacanya dua kali.\n\nKamu tahu kamu harus jujur. Kamu tahu kamu tidak merasakannya dengan cara yang sama. Dan kamu tidak mau pura-pura — karena ia layak mendapat kejujuran itu.\n\nTapi ketika kamu mengetik balasanmu, ada bagian dari kamu yang bertanya:\n\nApakah kehadiranku yang membangun ini?",
    },
    {
      type: "question",
      text: "Pernahkah kamu bertanya —\nbukan apakah kamu salah,\ntapi apakah cara kamu hadir\npernah menjadi tanah\ndi mana seseorang membangun sesuatu\nyang tidak pernah kamu tanam?",
    },
    {
      type: "normal",
      text: "Dan Ari — yang tidak pernah berkata apa-apa.\n\nKamu berteman dengan Ari dengan tulus. Kamu hadir dengan cara yang sama seperti kamu dengan semua orang. Dan tidak pernah terlintas bahwa ketulusanmu bisa dibaca sebagai sesuatu yang lebih.\n\nKamu tidak menyembunyikan apapun.\nKamu hanya tidak tahu ada yang perlu diklarifikasi.",
    },
    {
      type: "poem",
      text: "tidak bermaksud menyakiti\nbukan berarti\ntidak menyakiti\n\nkeduanya bisa benar\ndi waktu yang sama",
    },
    {
      type: "highlight",
      text: "Pertanyaan yang perlu kamu dudukkan —\nbukan tentang niatmu.\n\nNiatmu tulus. Itu tidak perlu dipertanyakan.\n\nTapi tentang kesadaran:\n\nApakah kamu tahu bahwa kehadiranmu punya berat\nbagi orang yang menerimanya,\nbahkan ketika kamu tidak bermaksud memberikan berat itu?",
    },
    {
      type: "question",
      text: "Ini bukan tentang menjadi lebih dingin.\nBukan tentang membatasi cara kamu hadir.\n\nIni tentang satu pertanyaan sederhana:\n\nApakah kamu sadar\nbahwa kehangatan yang kamu berikan dengan bebas\nmungkin diterima seseorang\nsebagai sesuatu yang eksklusif?",
    },
    {
      type: "poem",
      text: "antinominya bukan\nbahwa kamu salah\n\nantinominya adalah —\nkamu tidak pernah tahu\nbahwa seseorang sedang membaca\nsetiap gerakmu\nseperti peta\nmenuju suatu tempat\nyang tidak pernah kamu tuju",
    },
  ],

  sena: [
    {
      type: "immersion",
      text: "Kamu percaya bahwa perasaan yang tidak diucapkan adalah perasaan yang belum selesai.",
    },
    {
      type: "immersion",
      text: "Jadi ketika ia terlalu penuh untuk disimpan — kamu melakukan satu-satunya hal yang kamu tahu cara melakukannya.",
    },
    {
      type: "normal",
      text: "Kamu tumbuh di dalam keluarga yang berbicara tentang segalanya.\nKonflik diselesaikan di meja makan. Cinta dinyatakan dengan kalimat yang jelas.\n\nDan kamu membawa itu ke dalam cara kamu mencintai.\n\nBagi kamu, diam bukan kebajikan. Diam adalah sesuatu yang menggantung — dan sesuatu yang menggantung cepat atau lambat harus diselesaikan.",
    },
    {
      type: "normal",
      text: "Kamu mengenal seseorang bernama Kael.\n\nKael hadir dengan hangat — mengirim pesan di waktu yang tepat, mengingat hal-hal kecil yang bahkan orang terdekat sering lupa.\n\nDan kamu mulai percaya bahwa hangat itu untukmu.",
    },
    {
      type: "poem",
      text: "ia tidak pernah berjanji\n\nia hanya hadir\ndengan cara yang terasa\nseperti janji\n\ndan kamu\nmempercayainya",
    },
    {
      type: "normal",
      text: "Berbulan-bulan kamu menyimpannya.\n\nBerbulan-bulan kamu memperhatikan caranya membalas pesanmu, caranya mengingatmu, caranya hadir — dan kamu mengumpulkan semua itu seperti bukti.\n\nSampai suatu malam kamu tidak bisa tidak berkata.",
    },
    {
      type: "highlight",
      text: "Kamu mengirim satu pesan:\n\n\"Aku mau jujur tentang sesuatu. Boleh?\"\n\nDan ia membalas dalam dua menit: \"Boleh. Selalu.\"\n\nKamu mengetik panjang. Menghapus. Mengetik lagi. Menghapus lagi.\n\nAkhirnya kamu kirim tiga kalimat saja.\n\nTiga kalimat yang sudah kamu simpan berbulan-bulan.",
    },
    {
      type: "normal",
      text: "Dan Kael membacanya. Dua kali.\n\nKemudian mengetik sesuatu yang tidak pernah kamu bayangkan akan menjadi jawaban dari tiga kalimat itu:\n\n\"Aku senang kamu cerita. Aku menghargai keberanianmu.\nTapi aku harus jujur — aku tidak merasakannya dengan cara yang sama.\nDan aku tidak mau pura-pura, karena kamu layak mendapat kejujuran itu.\"",
    },
    {
      type: "question",
      text: "Kamu membaca kalimat itu berkali-kali.\n\nDan di antara semua yang kamu rasakan malam itu —\nada sesuatu yang aneh:\n\nSesuatu yang terasa seperti lega.\n\nSeperti akhirnya kamu tahu di mana kamu berdiri.",
    },
    {
      type: "poem",
      text: "yang paling menyakitkan\nbukan penolakannya\n\ntapi menyadari\nbahwa selama ini\nkamu hidup di dalam cerita\nyang hanya kamu yang menulis\n\ndan sekarang\nkamu tahu\ndi mana cerita itu berakhir",
    },
    {
      type: "highlight",
      text: "Kamu menangis malam itu.\n\nBukan karena ditolak.\nTapi karena tiba-tiba kamu bisa melihat batas yang selama ini kabur.\n\nBatas antara apa yang nyata — dan apa yang kamu bangun sendiri.\n\nDan batas itu, meskipun menyakitkan, seperti pintu yang akhirnya punya pegangan.",
    },
    {
      type: "normal",
      text: "Ada orang lain yang menerima kehadiran Kael — namanya Ari.\n\nAri tidak pernah berkata apa-apa.\nAri memilih diam, dan terus menyimpan sesuatu yang tidak pernah dikonfirmasi.\n\nKamu dan Ari menerima hal yang sama dari orang yang sama.\nTapi kamu memilih kata — dan Ari memilih diam.\n\nDua cara berbeda dari satu antinomi yang sama.",
    },
    {
      type: "question",
      text: "Bukan berarti caramu lebih benar.\nBukan berarti Ari salah.\n\nHanya —\n\nkamu yang memilih untuk tahu.\nDan tahu itu kadang menyakitkan.\nTapi juga membebaskan.",
    },
    {
      type: "poem",
      text: "keberanian bukan\ntidak takut\n\nkeberanian adalah\nberkata\nmeskipun tanganmu gemetar\nketika mengirimnya",
    },
  ],

  ari: [
    {
      type: "immersion",
      text: "Kamu tidak percaya pada kata-kata — setidaknya tidak lebih dari yang dilakukan seseorang.",
    },
    {
      type: "immersion",
      text: "Bagi kamu, yang nyata adalah yang terasa. Dan kamu merasakannya.",
    },
    {
      type: "normal",
      text: "Kamu sudah lama belajar bahwa kata-kata bisa berbohong.\nTapi tindakan — tindakan tidak bisa berpura-pura.\n\nJadi kamu membaca orang dari cara mereka hadir, bukan dari apa yang mereka klaim.\n\nDan ketika seseorang bernama Kael mulai hadir di hidupmu — kamu membacanya dengan sangat teliti.",
    },
    {
      type: "normal",
      text: "Kael selalu ingat minumanmu tanpa ditanya.\nKael merespons ceritamu dengan cara yang terasa seperti seseorang yang benar-benar menyimak.\nKael datang lebih awal dari yang dijanjikan. Pulang lebih lambat dari yang diperlukan.\n\nDan kamu — yang tidak pernah percaya pada kata-kata tapi percaya pada semua ini — mulai meyakini bahwa ini nyata.",
    },
    {
      type: "poem",
      text: "kamu tidak butuh ia berkata\n\ncaranya hadir\nsudah bicara\nlebih keras\ndari kata apapun\n\nsetidaknya\nitu yang kamu percaya",
    },
    {
      type: "highlight",
      text: "Yang tidak kamu sadari:\n\nSemua yang kamu baca sebagai tanda —\nitu memang tanda.\n\nTapi tanda dari siapa Kael —\nbukan tanda dari apa yang Kael rasakan terhadapmu.\n\nDua hal yang terasa sama dari luar.\nDua hal yang sangat berbeda dari dalam.",
    },
    {
      type: "normal",
      text: "Dan kamu tidak pernah bertanya.\n\nBukan karena takut — tapi karena bagi kamu, jika harus bertanya, berarti jawabannya sudah tidak sepasti yang kamu percaya.\n\nJadi kamu diam.\nDan menyimpan.\nDan terus membaca gestur-gestur itu sebagai konfirmasi dari sesuatu yang tidak pernah dikonfirmasi.",
    },
    {
      type: "question",
      text: "Pernahkah kamu berhenti sejenak —\ndi tengah semua tanda yang kamu kumpulkan itu —\ndan bertanya kepada dirimu sendiri:\n\nApakah aku membaca yang memang ada?\nAtau aku membaca yang aku ingin ada?",
    },
    {
      type: "normal",
      text: "Ada orang lain yang juga menerima kehadiran Kael — namanya Sena.\n\nSena berkata. Satu malam, tiga kalimat. Dan mendapat jawaban yang menyakitkan — tapi juga kejelasan.\n\nKamu tidak tahu tentang itu.\nKamu hanya tahu tentang kamu dan Kael — tentang kedekatan yang nyata, dan makna yang hanya kamu yang tahu ada di sana.",
    },
    {
      type: "highlight",
      text: "Dan begitulah kamu terus berjalan.\n\nKael hadir dengan hangat — seperti biasa.\nKamu menerima dengan makna yang Kael tidak tahu kamu berikan.\n\nDekat.\nAkrab.\nDalam keheningan yang terasa seperti kedekatan bagi kalian berdua —\ntapi diisi dengan hal yang sangat berbeda.",
    },
    {
      type: "poem",
      text: "keheningan bisa terasa seperti jawaban\nbagi orang yang cukup ingin percaya\nbahwa pertanyaannya\nsudah terjawab\n\nkamu cukup ingin percaya\nbukan?",
    },
    {
      type: "question",
      text: "Kamu pernah berada di sini — kamu sedang di sini.\n\nDekat dengan seseorang.\nNyaman.\nTapi diam-diam kamu tahu —\natau diam-diam kamu tidak mau tahu —\nbahwa mungkin kalian tidak sedang memegang hal yang sama\ndi dalam keheningan yang sama.",
    },
    {
      type: "normal",
      text: "Tidak ada percakapan yang memecahkan itu.\nTidak ada momen yang mengubah segalanya.\n\nKamu hanya terus ada — bersama, akrab, hangat.\n\nDan di dalam keheningan itu, kamu belajar tinggal bersama dua hal sekaligus:\n\nKedekatan yang nyata.\nDan makna yang tidak pernah dikonfirmasi.\n\nKeduanya hadir. Keduanya nyata. Tidak ada yang pergi.",
    },
    {
      type: "poem",
      text: "mungkin bukan dia yang kamu rindukan\n\nmungkin kamu merindukan\nversi dirimu\nyang percaya\nbahwa seseorang seperti itu\nbisa benar-benar ada\n\nuntukmu\n\nsendiri",
    },
  ],
};

const closingByRole = {
  kael: "Kamu adalah orang yang hadir dengan tulus. Dan itu indah. Tapi kesadaran — bahwa kehadiranmu punya berat bagi yang menerimanya — itu bukan beban. Itu tanggung jawab yang datang bersama cara kamu dicintai.",
  sena: "Kamu memilih untuk tahu. Itu bukan kelemahan. Itu keberanian — bentuk keberanian yang paling sunyi: memilih kejelasan meski harus melewati luka dulu.",
  ari: "Kamu hidup di dalam sesuatu yang nyata tapi tidak pernah bernama. Dan mungkin satu hari kamu akan memutuskan — apakah kamu mau terus menyimpannya, atau akhirnya memeriksa apakah peta yang kamu pegang memang peta yang sama.",
};

const breathTextByRole = {
  kael: "Pikirkan seseorang yang pernah kamu perlakukan dengan hangat —\ntanpa bermaksud lebih.\n\nApakah mereka tahu itu?\nApakah kamu tahu apa yang mereka baca dari caramu?",
  sena: "Pikirkan seseorang yang caranya hadir pernah membuatmu percaya —\nbahwa mungkin ini lebih dari biasa.\n\nApakah kamu masih percaya itu?\nAtau kamu sudah tahu jawabannya tapi belum siap menerimanya?",
  ari: "Pikirkan seseorang yang caranya dekat terasa berbeda —\nyang tanda-tandanya sudah kamu kumpulkan lama.\n\nTapi belum pernah kamu tanyakan langsung.\n\nMengapa?",
};

function detectRole(answers) {
  const counts = { kael: 0, sena: 0, ari: 0 };
  answers.forEach((a) => { if (a) counts[a]++; });
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
}

function useIntersection(threshold = 0.1) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) { setVisible(true); obs.disconnect(); } },
      { threshold }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return [ref, visible];
}

function useMounted(delay = 80) {
  const [ready, setReady] = useState(false);
  useEffect(() => { const t = setTimeout(() => setReady(true), delay); return () => clearTimeout(t); }, []);
  return ready;
}

function splitLines(text) {
  return text.split("\n").map((line, i, arr) => (
    <span key={i}>
      {line}
      {i < arr.length - 1 && <br />}
    </span>
  ));
}

function Block({ block, roleColor, delay = 0 }) {
  const [ref, visible] = useIntersection(0.08);

  const fadeStyle = {
    opacity: visible ? 1 : 0,
    transform: visible ? "translateY(0)" : "translateY(22px)",
    transition: `opacity 0.8s ease ${delay}s, transform 0.8s ease ${delay}s`,
  };

  if (block.type === "immersion") return (
    <p ref={ref} style={{
      ...fadeStyle,
      fontSize: "clamp(1.5rem, 3.5vw, 2rem)",
      fontFamily: "'Playfair Display', Georgia, serif",
      fontStyle: "italic",
      fontWeight: 700,
      color: "#0f0d0b",
      lineHeight: 1.25,
      letterSpacing: "-0.02em",
    }}>
      {block.text}
    </p>
  );

  if (block.type === "poem") return (
    <div ref={ref} style={{
      ...fadeStyle,
      padding: "1.8rem 0 1.8rem 1.8rem",
      borderLeft: `1px solid ${roleColor}55`,
    }}>
      {block.text.split("\n").map((line, j) => (
        <span key={j} style={{ display: "block" }}>
          <span style={{
            fontFamily: "'Playfair Display', Georgia, serif",
            fontStyle: "italic",
            fontSize: line === "" ? "0.4rem" : "0.95rem",
            color: "#a09080",
            lineHeight: line === "" ? 0.8 : 1.9,
            letterSpacing: "0.01em",
          }}>
            {line === "" ? "\u00A0" : line}
          </span>
        </span>
      ))}
    </div>
  );

  if (block.type === "highlight") return (
    <div ref={ref} style={{
      ...fadeStyle,
      padding: "1.6rem 1.6rem 1.6rem 1.8rem",
      background: `${roleColor}08`,
      borderLeft: `2px solid ${roleColor}88`,
    }}>
      <p style={{
        fontFamily: "'Playfair Display', Georgia, serif",
        fontSize: "1.02rem",
        lineHeight: 2.0,
        color: "#1a1612",
        margin: 0,
        fontWeight: 400,
      }}>
        {splitLines(block.text)}
      </p>
    </div>
  );

  if (block.type === "question") return (
    <p ref={ref} style={{
      ...fadeStyle,
      fontFamily: "'Playfair Display', Georgia, serif",
      fontStyle: "italic",
      fontSize: "1.05rem",
      lineHeight: 2.05,
      color: "#1a1612",
      fontWeight: 500,
      borderTop: "1px solid #e8e0d4",
      borderBottom: "1px solid #e8e0d4",
      padding: "1.4rem 0",
    }}>
      {splitLines(block.text)}
    </p>
  );

  return (
    <p ref={ref} style={{
      ...fadeStyle,
      fontFamily: "'Playfair Display', Georgia, serif",
      fontSize: "1.05rem",
      lineHeight: 2.0,
      color: "#2a2318",
      fontWeight: 400,
    }}>
      {splitLines(block.text)}
    </p>
  );
}

export default function AntinomyOfIntent() {
  const [phase, setPhase] = useState("splash");
  const [qIndex, setQIndex] = useState(0);
  const [answers, setAnswers] = useState([]);
  const [picked, setPicked] = useState(null);
  const [role, setRole] = useState(null);
  const [breathDone, setBreathDone] = useState(false);
  const mounted = useMounted();
  const storyRef = useRef(null);

  const roleData = role ? ROLES[role] : null;

  function handleAnswer(value, roleHint) {
    setPicked(value);
    const next = [...answers, roleHint];
    setTimeout(() => {
      if (qIndex < gateQuestions.length - 1) {
        setAnswers(next);
        setQIndex(i => i + 1);
        setPicked(null);
      } else {
        const detected = detectRole(next);
        setRole(detected);
        setAnswers(next);
        setPhase("breath");
      }
    }, 520);
  }

  function handleBreath() {
    setPhase("story");
    setTimeout(() => storyRef.current?.scrollTo({ top: 0 }), 50);
  }

  const css = `
    @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500;1,600;1,700&family=DM+Sans:wght@300;400;500&display=swap');

    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    html, body { height: 100%; background: #f2ede6; }

    :root {
      --bg: #f2ede6;
      --ink: #1a1612;
      --muted: #8a7e6e;
      --faint: #e4ddd2;
    }

    .btn-choice {
      width: 100%;
      padding: 1rem 1.3rem;
      background: transparent;
      border: 1px solid #ddd5c4;
      border-radius: 2px;
      cursor: pointer;
      text-align: left;
      font-family: 'Playfair Display', Georgia, serif;
      font-size: 0.95rem;
      color: #5a5040;
      line-height: 1.65;
      transition: border-color 0.2s, color 0.2s, background 0.2s, transform 0.2s;
    }
    .btn-choice:hover {
      color: #1a1612;
      border-color: #b8a888;
      background: rgba(200,185,160,0.06);
      transform: translateX(4px);
    }
    .btn-choice.picked {
      color: #1a1612;
      border-color: #b8a888;
      background: rgba(200,185,160,0.1);
      transform: translateX(4px);
    }

    .btn-primary {
      padding: 0.85rem 2.6rem;
      background: #1a1612;
      color: #f2ede6;
      border: none;
      border-radius: 2px;
      cursor: pointer;
      font-family: 'DM Sans', sans-serif;
      font-size: 0.72rem;
      font-weight: 500;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      transition: opacity 0.2s, transform 0.2s;
    }
    .btn-primary:hover { opacity: 0.75; transform: translateY(-1px); }

    .btn-ghost {
      background: transparent;
      border: none;
      cursor: pointer;
      font-family: 'DM Sans', sans-serif;
      font-size: 0.68rem;
      font-weight: 500;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #8a7e6e;
      transition: color 0.2s, transform 0.2s;
      padding: 0;
    }
    .btn-ghost:hover { color: #1a1612; transform: translateX(5px); }

    .noise {
      position: fixed; top: 0; left: 0; width: 100%; height: 100%;
      pointer-events: none; z-index: 0; opacity: 0.025;
      background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
      background-size: 200px 200px;
    }

    .fade-in {
      opacity: 0;
      transform: translateY(16px);
      transition: opacity 0.7s ease, transform 0.7s ease;
    }
    .fade-in.ready {
      opacity: 1;
      transform: translateY(0);
    }

    @media (max-width: 600px) {
      .gate-wrap { padding: 2rem 1.3rem !important; }
      .story-wrap { padding: 3rem 1.3rem 6rem !important; }
    }
  `;

  const pageBase = {
    minHeight: "100vh",
    background: "var(--bg)",
    position: "relative",
    overflowX: "hidden",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  };

  const label = (text) => (
    <p style={{
      fontSize: "0.62rem",
      letterSpacing: "0.22em",
      textTransform: "uppercase",
      color: "#c0b0a0",
      fontFamily: "'DM Sans', sans-serif",
      fontWeight: 500,
    }}>{text}</p>
  );

  return (
    <>
      <style>{css}</style>
      <div className="noise" />

      {phase === "splash" && (
        <div style={pageBase}>
          <div className={`fade-in ${mounted ? "ready" : ""}`} style={{
            textAlign: "center",
            maxWidth: "480px",
            padding: "2rem",
            position: "relative",
            zIndex: 1,
          }}>
            <div style={{ width: 1, height: 52, background: "#c8baa8", margin: "0 auto 2.4rem" }} />
            {label("Catatan Antinomi")}
            <h1 style={{
              fontFamily: "'Playfair Display', Georgia, serif",
              fontStyle: "italic",
              fontSize: "clamp(2rem, 5vw, 2.8rem)",
              fontWeight: 700,
              color: "#0f0d0b",
              lineHeight: 1.15,
              margin: "1rem 0 0.4rem",
              letterSpacing: "-0.02em",
            }}>
              Antinomi Niat<br />dan Persepsi
            </h1>
            <p style={{
              fontFamily: "'Playfair Display', Georgia, serif",
              fontStyle: "italic",
              fontSize: "1rem",
              color: "#8a7e6e",
              lineHeight: 1.65,
              margin: "0.6rem 0 0.5rem",
            }}>
              Ketika kehadiran seseorang dibaca sebagai cinta<br />yang tidak pernah ia maksudkan
            </p>
            <p style={{
              fontFamily: "'DM Sans', sans-serif",
              fontSize: "0.78rem",
              color: "#b8a898",
              letterSpacing: "0.05em",
              margin: "0 0 2.8rem",
            }}>
              Tiga orang · Satu antinomi · 10 menit
            </p>
            <button className="btn-primary" onClick={() => setPhase("gate")}>
              ▶&nbsp;&nbsp;Mulai Membaca
            </button>
            <div style={{ width: 1, height: 52, background: "#c8baa8", margin: "2.4rem auto 0" }} />
          </div>
        </div>
      )}

      {phase === "gate" && (
        <div style={{ ...pageBase }}>
          <div className={`gate-wrap fade-in ${mounted ? "ready" : ""}`} style={{
            maxWidth: "540px",
            width: "100%",
            padding: "2.5rem 1.8rem",
            position: "relative",
            zIndex: 1,
          }}>
            {label("Catatan Antinomi — Niat & Persepsi")}

            <div style={{ marginTop: "0.6rem", marginBottom: "0.8rem" }}>
              <div style={{
                height: 2,
                background: "#e8e0d4",
                borderRadius: 2,
                overflow: "hidden",
                marginBottom: "2.2rem",
              }}>
                <div style={{
                  height: "100%",
                  width: `${((qIndex) / gateQuestions.length) * 100}%`,
                  background: "#c8a882",
                  transition: "width 0.5s ease",
                }} />
              </div>
            </div>

            <p style={{
              fontFamily: "'Playfair Display', Georgia, serif",
              fontStyle: "italic",
              fontSize: "clamp(1.2rem, 3vw, 1.55rem)",
              fontWeight: 600,
              color: "#0f0d0b",
              lineHeight: 1.35,
              marginBottom: "2rem",
            }}>
              {gateQuestions[qIndex].text}
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: "0.7rem" }}>
              {gateQuestions[qIndex].options.map((opt) => (
                <button
                  key={opt.value}
                  className={`btn-choice ${picked === opt.value ? "picked" : ""}`}
                  onClick={() => handleAnswer(opt.value, opt.role)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <p style={{
              marginTop: "2.4rem",
              fontFamily: "'DM Sans', sans-serif",
              fontSize: "0.72rem",
              color: "#c8baa8",
              letterSpacing: "0.1em",
            }}>
              {qIndex + 1} / {gateQuestions.length}
            </p>
          </div>
        </div>
      )}

      {phase === "breath" && roleData && (
        <div style={{ ...pageBase }}>
          <div className={`gate-wrap fade-in ${mounted ? "ready" : ""}`} style={{
            maxWidth: "540px",
            width: "100%",
            padding: "2.5rem 1.8rem",
            position: "relative",
            zIndex: 1,
          }}>
            <div style={{
              width: 36,
              height: 2,
              background: roleData.color,
              marginBottom: "2.4rem",
            }} />

            <p style={{
              fontFamily: "'Playfair Display', Georgia, serif",
              fontStyle: "italic",
              fontSize: "clamp(1.3rem, 3vw, 1.65rem)",
              fontWeight: 600,
              color: "#0f0d0b",
              lineHeight: 1.3,
              marginBottom: "1.6rem",
            }}>
              Sebelum kamu masuk —
            </p>

            <p style={{
              fontFamily: "'Playfair Display', Georgia, serif",
              fontStyle: "italic",
              fontSize: "1.02rem",
              color: "#5a5040",
              lineHeight: 2.05,
              marginBottom: "2.8rem",
            }}>
              {breathTextByRole[role].split("\n").map((line, i, arr) => (
                <span key={i}>
                  {line}
                  {i < arr.length - 1 && <br />}
                </span>
              ))}
            </p>

            <button className="btn-ghost" onClick={handleBreath}>
              Aku sudah. Bawa aku masuk →
            </button>
          </div>
        </div>
      )}

      {phase === "story" && role && roleData && (
        <div style={{ minHeight: "100vh", background: "var(--bg)", position: "relative", overflowX: "hidden" }}>
          <div
            ref={storyRef}
            className="story-wrap"
            style={{
              maxWidth: "680px",
              margin: "0 auto",
              padding: "4.5rem 1.8rem 8rem",
              position: "relative",
              zIndex: 1,
            }}
          >
            <header style={{ marginBottom: "3.5rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.8rem", marginBottom: "1rem" }}>
                <div style={{ width: 28, height: 1.5, background: roleData.color }} />
                {label("Catatan Antinomi")}
              </div>

              <h1 style={{
                fontFamily: "'Playfair Display', Georgia, serif",
                fontStyle: "italic",
                fontSize: "clamp(1.9rem, 4.5vw, 2.7rem)",
                fontWeight: 700,
                color: "#0f0d0b",
                lineHeight: 1.15,
                letterSpacing: "-0.02em",
                marginBottom: "0.4rem",
              }}>
                Antinomi Niat<br />dan Persepsi
              </h1>

              <p style={{
                fontFamily: "'Playfair Display', Georgia, serif",
                fontStyle: "italic",
                fontSize: "1.02rem",
                color: "#8a7e6e",
                lineHeight: 1.6,
                marginBottom: "1.8rem",
              }}>
                Ketika kehadiran seseorang dibaca sebagai cinta yang tidak pernah ia maksudkan
              </p>

              <div style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.6rem",
                padding: "0.55rem 1rem",
                border: `1px solid ${roleData.color}55`,
                background: `${roleData.color}0e`,
                borderRadius: "2px",
              }}>
                <div style={{ width: 6, height: 6, borderRadius: "50%", background: roleData.color }} />
                <span style={{
                  fontFamily: "'DM Sans', sans-serif",
                  fontSize: "0.72rem",
                  color: "#7a6e5e",
                  letterSpacing: "0.08em",
                }}>
                  Kamu membaca ini sebagai{" "}
                  <strong style={{ color: "#2a2018", textTransform: "capitalize" }}>{role}</strong>
                  {" "}—{" "}{roleData.emotion}
                </span>
              </div>

              <div style={{ marginTop: "2rem", height: "1px", background: "#e4ddd2" }} />
            </header>

            <article style={{ display: "flex", flexDirection: "column", gap: "1.9rem" }}>
              {storyByRole[role].map((block, i) => (
                <Block key={i} block={block} roleColor={roleData.color} delay={i < 3 ? i * 0.08 : 0} />
              ))}
            </article>

            <div style={{
              marginTop: "4rem",
              padding: "2rem",
              background: `${roleData.color}10`,
              borderLeft: `3px solid ${roleData.color}`,
            }}>
              <p style={{
                fontFamily: "'DM Sans', sans-serif",
                fontSize: "0.62rem",
                letterSpacing: "0.18em",
                textTransform: "uppercase",
                color: "#b0a090",
                marginBottom: "0.8rem",
              }}>
                Untuk kamu — yang membaca ini sebagai {role}
              </p>
              <p style={{
                fontFamily: "'Playfair Display', Georgia, serif",
                fontStyle: "italic",
                fontSize: "1rem",
                color: "#2a2018",
                lineHeight: 1.85,
              }}>
                {closingByRole[role]}
              </p>
            </div>

            <footer style={{ marginTop: "4rem" }}>
              <div style={{ height: "1px", background: "#e4ddd2", marginBottom: "2rem" }} />
              <div style={{ marginBottom: "1.5rem" }}>
                <p style={{
                  fontFamily: "'DM Sans', sans-serif",
                  fontSize: "0.62rem",
                  letterSpacing: "0.18em",
                  textTransform: "uppercase",
                  color: "#c0b0a0",
                  marginBottom: "0.6rem",
                }}>
                  Catatan berikutnya
                </p>
                <p style={{
                  fontFamily: "'Playfair Display', Georgia, serif",
                  fontStyle: "italic",
                  fontSize: "1rem",
                  color: "#4a4035",
                  lineHeight: 1.7,
                }}>
                  Dialektika Keheningan — Tentang sesuatu yang tidak pernah dikatakan, dan bagaimana kekosongan itu membentuk jarak.
                </p>
              </div>
              <p style={{
                fontFamily: "'DM Sans', sans-serif",
                fontSize: "0.72rem",
                color: "#c0b0a0",
                textAlign: "center",
                letterSpacing: "0.06em",
              }}>
                Catatan Antinomi · Ruang untuk memahami tegangan di dalam diri.
              </p>
            </footer>
          </div>
        </div>
      )}
    </>
  );
}