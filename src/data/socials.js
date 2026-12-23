// Social platforms offered in the dashboard; icons are Bootstrap Icons.
const socials = [
  { id: "linkedin", label: "LinkedIn", icon: "bi-linkedin" },
  { id: "github", label: "GitHub", icon: "bi-github" },
  { id: "instagram", label: "Instagram", icon: "bi-instagram" },
  { id: "facebook", label: "Facebook", icon: "bi-facebook" },
  { id: "x", label: "X (Twitter)", icon: "bi-twitter-x" },
  { id: "tiktok", label: "TikTok", icon: "bi-tiktok" },
  { id: "youtube", label: "YouTube", icon: "bi-youtube" },
  { id: "threads", label: "Threads", icon: "bi-threads" },
  { id: "telegram", label: "Telegram", icon: "bi-telegram" },
  { id: "dribbble", label: "Dribbble", icon: "bi-dribbble" },
  { id: "behance", label: "Behance", icon: "bi-behance" },
  { id: "medium", label: "Medium", icon: "bi-medium" },
  { id: "website", label: "Website", icon: "bi-globe" },
];

export const getSocial = (id) => socials.find((s) => s.id === id) || socials[socials.length - 1];

// Only http(s) links are rendered: blocks javascript:/data: URLs typed into the dashboard.
export const safeUrl = (url = "") => (/^https?:\/\/\S+$/i.test(url.trim()) ? url.trim() : "");

export default socials;
