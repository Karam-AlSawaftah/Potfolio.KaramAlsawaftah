/* ============================================================
   SITE CONTENT — edit this file to update the whole website.
   You should never need to touch index.html or style.css to
   add a project, a skill, or a new category.
   ============================================================ */

/* PRIVACY — this file is public, and so is its whole git history. Don't put
   anything here (even in a comment) that a stranger shouldn't know: no phone
   number, no street address, no other people's details. */

// Assembled from two parts so simple address-harvesting bots don't find it.
const EMAIL = ["Karamali3050", "gmail.com"].join("@");

const SITE = {
  name: "Karam Alsawaftah",
  role: "XR Developer",
  location: "Dieburg, Germany",
  // Portrait shown beside your name in the hero — remove the line to hide it.
  portrait: "public/Images/Me_image.webp",
  tagline:
    "Building immersive VR, AR and MR experiences — from shaders and real-time visuals to gameplay and spatial interaction.",
  summary:
    "XR Developer currently pursuing a degree in Augmented and Virtual Reality Design, bringing three years of hands-on experience in developing immersive VR, AR, and MR applications. Passionate about 3D development, spatial computing, and real-time rendering, with a strong drive to learn, adapt, and improve quickly.",
  contact: {
    email: EMAIL,
  },
  // Add or remove social links freely — they render automatically.
  links: [
    { label: "Email", url: `mailto:${EMAIL}` },
    { label: "GitHub", url: "https://github.com/Karam-Alsawaftah" },
    { label: "itch.io", url: "https://karam-alsawaftah.itch.io/" },
  ],
};

/* ------------------------------------------------------------
   PROJECT CATEGORIES — each one becomes a filter button, in this order.
   `short` labels its cards. Add an object here and give projects its id.
   ------------------------------------------------------------ */
const CATEGORIES = [
  {
    id: "commercial",
    label: "Commercial Projects",
    short: "Commercial",
    blurb: "Shipped, client-facing work developed professionally in industry.",
  },
  {
    id: "university",
    label: "University Projects",
    short: "University",
    blurb:
      "Projects built during my Expanded Realities studies at Darmstadt University of Applied Sciences.",
  },
  {
    id: "personal",
    label: "Personal Projects",
    short: "Personal",
    blurb: "Prototypes, jams and experiments made to explore new ideas fast.",
  },
];

/* ------------------------------------------------------------
   PROJECTS — copy any object, edit it, done. Their order here is their order
   on the page. Projects with an `image` get a card; those without one are
   listed under "Other projects" until they have a picture.
   Fields:
     id         unique slug, no spaces — also the shareable link: yoursite/#id
                opens that project directly
     category   one of the CATEGORIES ids above
     badge      short tech tag shown on the card (VR / AR / MR ...)
     role       what YOU did on it
     timeframe  optional string
     featured   optional: true gives the card the full width of the page
     image      path to the card's picture; without one, see above
     imageFocus optional: which part of the picture stays visible when the
                card crops it, "across down": "0% 0%" is the top left,
                "100% 100%" the bottom right; the middle if omitted
     preview    optional: what the card shows while the mouse is over it —
                a short silent clip (.mp4, 5–8 s, about 720px wide, under
                1 MB) or a second picture, which drifts slowly
     summary    one-paragraph description
     highlights bullet points of your contributions
     tech       list of tools/tech shown as chips
     links      external links (article, store page, company ...)
     media      images & videos shown in the detail popup that opens when the
                card is clicked. Optional — omit it and the popup shows `image`
                (or just text if there is no image either).

   MEDIA — an array of items, each one of these shapes:
     { type: "image",   src: "public/Images/my-project/shot1.jpg", alt: "…" }
     { type: "video",   src: "public/Videos/my-project/clip.mp4", poster: "…" }  // local file
     { type: "youtube", url: "https://youtu.be/VIDEO_ID", title: "…" }           // or id: "VIDEO_ID"
   YouTube videos show a play button first and only contact YouTube once it is
   pressed. The preview picture is the item's `poster`, or the project's `image`.
   Put local images under public/Images/… and local videos under public/Videos/…
   (paths are relative to the site root, same style as the rest of the site).
   Example:
     media: [
       { type: "image",   src: "public/Images/beyond-the-bones/lab.jpg", alt: "The fossil lab" },
       { type: "youtube", url: "https://youtu.be/dQw4w9WgXcQ", title: "Gameplay trailer" },
     ],
   ------------------------------------------------------------ */
const PROJECTS = [
  {
    id: "the-blu-expedition-taiwan",
    category: "commercial",
    badge: "Free-Roam VR",
    featured: true,
    title: "The Blu: Expedition Taiwan",
    role: "Technical Artist — Go360",
    timeframe: "2025 — 2026",
    image: "public/Images/Wevr_TheBlu-Dolphin.webp",
    imageFocus: "97% 100%", // keeps the studio's logo whole
    preview: "public/Images/Wevr_TheBlu-lab.webp",
    summary:
      "A large-scale free-roam VR experience that immerses visitors in Taiwan's underwater world. Guests physically walk through the venue in headsets, exploring coral reefs, shipwrecks and the deep ocean — guided by an AI robot, BT-11, on a mission to protect endangered white dolphins. Co-produced by VIVERSE, Wevr and Taiwan's Ministry of Culture, showing at VIVELAND VR Theme Park in Kaohsiung.",
    highlights: [
      "Designed and implemented shaders and visual systems for real-time applications",
      "Produced and optimized 3D assets, including modeling and rigging",
      "Contributed to a location-based experience featuring blue whales, hammerhead sharks, bioluminescent caves and gesture-based interactions",
    ],
    tech: ["Unity", "Shaders", "3D Modeling", "Rigging", "Free-Roam VR"],
    links: [
      {
        label: "Project Announcement",
        url: "https://wevr.com/highlights/wevr-launches-the-blu-expedition-taiwan",
      },
      { label: "Go360 Studio", url: "https://www.go360.cz/" },
    ],
    media: [
       { type: "image",   src: "public/Images/Wevr_TheBlu-lab.webp", alt: "Dive Lab" },
       { type: "youtube", url: "https://youtu.be/dK7bl96GGmE?si=4XTELTsHOHCLQuyp", title: "Trailer" },
     ],
  },
  {
    id: "ARVI",
    category: "university",
    title: "ARVI — Autonomous Robotic Virtual Intelligence",
    image: "public/Images/ARVI.webp",
    imageFocus: "50% 45%", // the face, just below the poster title
    preview: "public/Videos/previews/ARVI.mp4",
    badge: "MR",
    role: "MR Developer",
    summary:
      "A mixed reality AI companion, built for our sixth-semester project, that interacts with the user in their physical space. The project explores how AI can be integrated into the identity of the AVRD course, creating a virtual friend that responds to the user's environment and actions. Answering questions, providing information, and engaging in playful interactions, the AI companion enhances the user's experience of mixed reality.",
    highlights: [
      "Brought AI into mixed reality, creating a virtual companion that interacts with the user in their physical space",
      "Made use of passthrough and spatial awareness to create a more immersive and interactive experience",
    ],
    tech: ["Unity", "Mixed Reality", "Passthrough", "OpenXR"],
    links: [{
        label: "Watch the Trailer",
        url: "https://youtu.be/5-wy2LQBra0?si=IZQnGaoxLJqkGC4P",
      },],
    media: [
      { type: "image",   src: "public/Images/ARVI.webp", alt: "ARVI Poster"},
      { type: "youtube", url: "https://youtu.be/5-wy2LQBra0?si=IZQnGaoxLJqkGC4P", title: "ARVI Trailer" },
      { type: "video", src: "public/Videos/ARVI_Interactions.mp4", poster: "public/Images/ARVI_Interactions_poster.webp", title: "ARVI Interactions" }
    ],
  },
  {
    id: "beyond-the-bones",
    category: "university",
    badge: "VR",
    title: "Beyond the Bones",
    role: "Gameplay Programming · Audio Design · QA",
    image: "public/Images/BEYOND_THE_BONES_4.webp",
    preview: "public/Images/BeyondTheBones_1.webp",
    timeframe: "Meta Quest 3 / 3S",
    summary:
      "An educational VR experience developed with the Senckenberg Naturmuseum Frankfurt that teaches visitors how paleontologists analyze fossils. Players step into the role of a researcher investigating the Psittacosaurus mongoliensis specimen, using research tools to reconstruct and understand the prehistoric creature.",
    highlights: [
      "Implemented core gameplay systems and interactions in Unity",
      "Designed and integrated the audio for the experience",
      "Ran quality assurance across the project for Quest 3 hardware",
    ],
    tech: ["Unity", "C#", "Meta Quest 3", "Spatial Audio"],
    links: [
      {
        label: "Play on itch.io",
        url: "https://ricci-42.itch.io/beyond-the-bones",
      },
    ],
     media: [
       { type: "image",   src: "public/Images/BeyondTheBones_1.webp", alt: "The fossil lab" },
       { type: "youtube", url: "https://youtu.be/2Bncz7aFX3M?si=HvEyDO2P55zTwhNN", title: "Trailer" },
     ],
  },
  {
    id: "spatschlucht-ar",
    category: "university",
    badge: "AR",
    title: "Spatschlucht Geological AR",
    role: "AR Developer",
    summary:
      "A mobile AR application for geological visualization, designed for visitors of the Spatschlucht Greisheim. The app overlays geological data and reconstructions onto the real landscape, turning a walk through the gorge into an interactive lesson in earth history.",
    highlights: [
      "Built a mobile AR app for on-site geological visualization",
      "Designed the experience around real visitor paths through the gorge",
    ],
    tech: ["Unity", "ARCore", "ARKit", "Mobile AR"],
    links: [],
  },
  {
    id: "mr-pong",
    category: "university",
    badge: "MR",
    title: "Mixed Reality Pong",
    role: "MR Developer",
    image: "public/Images/MR_Pong.webp",
    summary:
      "A mixed reality experiment for a university course, where players juggle a virtual ping pong ball in their own room. We planned to build it out with arcade-style mechanics and roguelike elements.",
    highlights: [
      "Explored passthrough-based MR mechanics through one simple challenge: keep the ball in the air",
      "Prototyped interactions that blend a virtual ball with the physical room",
    ],
    tech: ["Unity", "Mixed Reality", "Passthrough", "OpenXR"],
    links: [],
  },
  {
    id: "WebXR-Elective-Project",
    category: "university",
    badge: "WebXR",
    title: "WebXR Smashing Game",
    role: "Sole WebXR Developer",
    summary:
      "A WebXR game built for our elective project, where players smash virtual objects in a 3D space using their hands. The game leverages WebXR technology to provide an immersive experience directly in the browser, without the need for additional software or installations.",
    highlights: [
      "Developed the core WebXR functionality from the ground up",
      "Implemented controller velocity tracking and interaction mechanics for immersive gameplay",
      "Created a satisfying smashing experience with responsive feedback and visual effects",
    ],
    tech: ["WebXR", "JavaScript", "A-Frame", "Three.js"],
    links: [],
  },
  {
    id: "bard-adventure",
    category: "university",
    badge: "Electronics / Unity",
    title: "Bard Adventure — Arduino & Unity",
    role: "Electronics & Unity Developer",
    summary:
      "A hybrid electronics and Unity project where players control a MIDI flute to play a bard character in a rhythm dungeon crawler game. The project combines physical electronics with digital gameplay, allowing players to interact with the game world through musical input.",
    highlights: [
      "Designed and built a MIDI flute using Arduino for physical interaction",
      "Integrated the MIDI input with Unity to control the bard character in-game",
      "Implemented rhythm-based gameplay mechanics that respond to the player's musical input",
    ],
    tech: ["Arduino", "MIDI", "Unity", "C#"],
    links: [],
  },
  {
    id: "vr-roguelike-whack-a-mole",
    category: "personal",
    badge: "VR · Game Jam",
    title: "VR Roguelike Whack-a-Mole",
    role: "Developer — Hackathon Project",
    summary:
      "A VR roguelike 'Whack-a-Mole' style game built during a hackathon, focused on rapid prototyping and fast gameplay iteration. Escalating waves, upgrades and physical swings turn a fairground classic into a frantic roguelike loop.",
    highlights: [
      "Prototyped, built and iterated the full game loop within hackathon time constraints",
      "Focused on physical, embodied interaction and 'one more run' pacing",
    ],
    tech: ["Unity", "C#", "VR", "Rapid Prototyping"],
    links: [],
  },
  {
    id: "XR-Gizmos",
    category: "personal",
    badge: "XR · Tool Development",
    title: "XR Gizmos",
    role: "Developer — Personal Project",
    image: "public/Images/XRGizmos2.webp",
    summary:
      "Unity's Gizmos are Great... until you want to use them in XR. This project is a set of reusable XR components that bring Gizmo-like functionality to VR and AR development, allowing for rapid prototyping and debugging in immersive environments.",
    highlights: [
      "Developed a set of reusable XR components for rapid prototyping",
      "Created a comprehensive documentation system for the tools",
    ],
    tech: ["Unity", "C#", "XR", "Tool Development"],
    links: [
      {
        label: "View on itch.io",
        url: "https://karam-alsawaftah.itch.io/xrgizmos-for-unity",
      },
    ],
  },
  {
    id: "Project-DC",
    category: "personal",
    badge: "VR · Game Development",
    title: "Project DC",
    role: "Developer — Personal Project",
    summary:
      "Project DC (WIP) is a chaotic, story-driven arcade action game about a group of broke university students forced into intergalactic delivery work to avoid a predatory debt trap. This project is still in development.",
    highlights: [
      "Developed the core gameplay mechanics for the VR game",
      "Developed a Multi Physics system to handle complex interactions and collisions between a moving ship which holds the players and the environment",
      "Synchronized multiplayer interactions and physics across networked players, ensuring a consistent and immersive experience for all participants",
    ],
    tech: ["Unity", "C#", "VR", "Game Development","Multiplayer"],
    links: [],
  }
];

/* ------------------------------------------------------------
   EXPERIENCE
   ------------------------------------------------------------ */
const EXPERIENCE = [
    {
    company: "Human Factors Lab H_da",
    url: "https://design.h-da.de/forschung/human-factors-lab",
    role: "Tech Supervisor & Project Assistant",
    period: "October 2026 - Present",
    description:
      "The Human Factors Lab in the Department of Design at Hochschule Darmstadt researches digital technologies and their use in human needs related contexts. Ergonomics, usability engineering, user experience design and human-robot collaboration are disciplines related to human cognitive and physical characteristics.",
    points: [
      "Maintain and manage VR headsets, professional cameras, motion capture suits, and other lab equipment across multiple product varieties",
      "Maintain electronics equipment, including microcontrollers, sensors, and individual components used for prototyping",
      "Support students with coding and 3D real-time rendering using various tools and software",
      "Assist with interaction design for XR equipment and guide students through electronics experiments",
    ]
  },
  {
    company: "Go360",
    url: "https://www.go360.cz/",
    role: "Technical Artist",
    period: "February 2025 — 2026",
    description:
      "Full-service xR creative studio (Prague / Munich) with 48+ immersive projects for brands like DHL, Deutsche Telekom and Harley-Davidson. Working on 'The Blu: Expedition Taiwan', a free-roam VR experience co-produced by VIVERSE, Wevr and Taiwan's Ministry of Culture.",
    points: [
      "Designed and implemented shaders and visual systems for real-time applications",
      "Produced and optimized 3D assets, including modeling and rigging",
    ],
  },

];

/* ------------------------------------------------------------
   EDUCATION
   ------------------------------------------------------------ */
const EDUCATION = [
  {
    degree: "Bachelor of Arts — Expanded Realities",
    field: "Augmented and Virtual Reality Design",
    school: "Darmstadt University of Applied Sciences (h_da)",
    period: "2023 — 2027",
  },
];

/* ------------------------------------------------------------
   SKILLS — grouped; add groups or items freely.
   ------------------------------------------------------------ */
const SKILLS = [
  {
    group: "Development",
    items: ["Unity 3D development", "C# programming", "WebXR", "JavaScript", "A-Frame", "Networking & Multiplayer"],
  },
  {
    group: "XR Frameworks",
    items: ["ARKit", "ARCore", "OpenXR", "Mixed Reality Toolkit (MRTK)", "XR Interaction Toolkit"],
  },
  {
    group: "3D & Real-Time",
    items: ["3D modeling", "Spatial audio", "Real-time rendering", "Shaders & VFX"],
  },
  {
    group: "Hardware",
    items: ["Arduino & electronics"],
  },
];

/* ------------------------------------------------------------
   LANGUAGES
   ------------------------------------------------------------ */
const LANGUAGES = [
  { name: "Arabic", level: "Native" },
  {
    name: "English",
    level: "Bilingual · C1",
    detail: "IELTS Band 7.5 · CEFR C1",
  },
  { name: "German", level: "B1" },
];
