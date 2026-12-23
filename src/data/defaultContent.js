// Demo content shown until the owner saves their own from /admin (and as fallback if Supabase is unreachable).
const defaultContent = {
  "template": "developer",
  "labels": {},
  "labelsEn": {},
  "toolsEn": [],
  "heroes": {},
  "settings": {
    "cvButton": true,
    "cvTemplate": "ats",
    "cvPhoto": "auto",
    "cvSource": "builtin",
    "cvFile": "",
    "cvFileEn": "",
    "bilingual": false,
    "contactForm": true
  },
  "sections": [
    {
      "id": "about",
      "visible": true
    },
    {
      "id": "skills",
      "visible": true
    },
    {
      "id": "experience",
      "visible": true
    },
    {
      "id": "education",
      "visible": true
    },
    {
      "id": "portfolio",
      "visible": true
    },
    {
      "id": "certificates",
      "visible": true
    },
    {
      "id": "awards",
      "visible": true
    },
    {
      "id": "languages",
      "visible": true
    },
    {
      "id": "testimonials",
      "visible": true
    },
    {
      "id": "contact",
      "visible": true
    }
  ],
  "profile": {
    "name": "Nama Anda",
    "role": "Profesi Anda",
    "photo": "",
    "roles": [
      "Software Developer",
      "Problem Solver",
      "Lifelong Learner"
    ],
    "heroLead": "Tulis satu kalimat singkat yang menggambarkan keahlian dan nilai yang Anda tawarkan.",
    "about": "Ceritakan tentang diri Anda di sini: pengalaman, bidang keahlian, dan apa yang membuat Anda bersemangat dalam pekerjaan. Semua teks ini dapat diubah dari dashboard di /admin.",
    "stats": [
      {
        "value": "5+",
        "label": "Tahun Pengalaman"
      },
      {
        "value": "20+",
        "label": "Klien"
      }
    ]
  },
  "skills": [
    {
      "icon": "bi-code-slash",
      "title": "Keahlian Utama",
      "desc": "Jelaskan keahlian utama Anda secara singkat."
    },
    {
      "icon": "bi-lightbulb",
      "title": "Pemecahan Masalah",
      "desc": "Contoh keahlian kedua beserta penjelasannya."
    },
    {
      "icon": "bi-people",
      "title": "Kolaborasi Tim",
      "desc": "Contoh keahlian ketiga beserta penjelasannya."
    },
    {
      "icon": "bi-graph-up-arrow",
      "title": "Manajemen Proyek",
      "desc": "Contoh keahlian keempat beserta penjelasannya."
    }
  ],
  "tools": [
    "Tool 1",
    "Tool 2",
    "Tool 3",
    "Tool 4",
    "Tool 5"
  ],
  "education": [
    {
      "title": "S1 Jurusan Anda",
      "period": "2016 - 2020",
      "place": "Nama Universitas"
    },
    {
      "title": "SMA/SMK",
      "period": "2013 - 2016",
      "place": "Nama Sekolah"
    }
  ],
  "experience": [
    {
      "title": "Jabatan Terbaru",
      "period": "Januari 2023 - Sekarang",
      "place": "Nama Perusahaan",
      "tasks": [
        "Tanggung jawab atau pencapaian utama",
        "Tanggung jawab atau pencapaian lainnya"
      ]
    },
    {
      "title": "Jabatan Sebelumnya",
      "period": "Juli 2020 - Desember 2022",
      "place": "Nama Perusahaan",
      "tasks": [
        "Tanggung jawab atau pencapaian utama"
      ]
    }
  ],
  "portfolio": [
    {
      "title": "Contoh Proyek Web",
      "year": "2025",
      "tech": "Teknologi yang dipakai",
      "category": "Web",
      "file": "/sample/project-1.svg",
      "link": ""
    },
    {
      "title": "Contoh Aplikasi Mobile",
      "year": "2024",
      "tech": "Teknologi yang dipakai",
      "category": "Mobile",
      "file": "/sample/project-2.svg",
      "link": ""
    },
    {
      "title": "Contoh Proyek Desain",
      "year": "2023",
      "tech": "Tools yang dipakai",
      "category": "Web",
      "file": "/sample/project-3.svg",
      "link": ""
    }
  ],
  "certificates": [
    {
      "title": "Nama Sertifikasi",
      "issuer": "Lembaga Penerbit",
      "year": "2024",
      "link": ""
    }
  ],
  "awards": [
    {
      "title": "Nama Penghargaan",
      "issuer": "Pemberi Penghargaan",
      "year": "2023",
      "desc": "Jelaskan singkat pencapaian Anda."
    }
  ],
  "languages": [
    {
      "name": "Bahasa Indonesia",
      "level": "native"
    },
    {
      "name": "Bahasa Inggris",
      "level": "advanced"
    }
  ],
  "testimonials": [
    {
      "name": "Nama Atasan / Klien",
      "role": "Jabatan, Perusahaan",
      "quote": "Tuliskan testimoni singkat dari rekan kerja atau klien di sini.",
      "photo": ""
    }
  ],
  "contact": {
    "address": "Kota, Provinsi",
    "email": "email@contoh.com",
    "whatsapp": "6281234567890",
    "blog": "",
    "socials": [
      {
        "platform": "linkedin",
        "url": "https://www.linkedin.com/"
      },
      {
        "platform": "instagram",
        "url": "https://www.instagram.com/"
      }
    ]
  },
  "theme": {
    "accent": "#2563eb",
    "accent2": "#06b6d4",
    "sidebar": "#0b1220"
  }
};

export default defaultContent;
