import type { InstructorProfile, StudentProfile, UserSummary } from "@repo/contracts";
import { devId } from "./ids";

/** Fictional people for development. Any resemblance to real persons is coincidental. */

const iso = (date: string) => new Date(`${date}T05:30:00.000Z`).toISOString();

export const ADMIN: UserSummary = {
  id: devId("usr", 1),
  name: "Arjun Mehta",
  email: "arjun.mehta@example.com",
  role: "super_admin",
  status: "active",
  avatarUrl: null,
  joinedAt: iso("2026-01-05"),
  lastActiveAt: iso("2026-12-07"),
};

interface InstructorSeed {
  n: number;
  name: string;
  slug: string;
  title: string;
  bio: string;
  specialties: string[];
  certifications: string[];
  years: number;
  languages: string[];
  featured: boolean;
  joined: string;
  status?: UserSummary["status"];
}

const INSTRUCTOR_SEEDS: InstructorSeed[] = [
  {
    n: 1,
    name: "Meera Iyer",
    slug: "meera-iyer",
    title: "Hatha & alignment teacher",
    bio: "Meera teaches classical Hatha with a strong focus on alignment and breath. She came to yoga after a long career in architecture and brings the same attention to structure to every class: clear cues, steady pacing and plenty of modifications so every body can find a safe version of each pose.",
    specialties: ["Hatha", "Alignment", "Beginners", "Back care"],
    certifications: ["500-hour Yoga Teacher Training", "Yoga for Back Care certificate"],
    years: 12,
    languages: ["English", "Tamil", "Hindi"],
    featured: true,
    joined: "2026-01-12",
  },
  {
    n: 2,
    name: "Rohan Kapoor",
    slug: "rohan-kapoor",
    title: "Vinyasa & strength coach",
    bio: "Rohan's classes link breath and movement into flowing sequences that build strength, mobility and focus. A former competitive swimmer, he loves helping students discover how strong and steady they can feel, and keeps every flow accessible with clear progressions.",
    specialties: ["Vinyasa", "Strength", "Mobility", "Arm balances"],
    certifications: ["200-hour Vinyasa Teacher Training", "Functional Mobility Specialist"],
    years: 8,
    languages: ["English", "Hindi", "Punjabi"],
    featured: true,
    joined: "2026-02-02",
  },
  {
    n: 3,
    name: "Kavya Nair",
    slug: "kavya-nair",
    title: "Prenatal & restorative specialist",
    bio: "Kavya supports students through pregnancy, postnatal recovery and times when the body needs gentleness. Her calm, nurturing classes blend restorative postures, breath awareness and practical tools for better sleep and lower stress.",
    specialties: ["Prenatal", "Postnatal", "Restorative", "Yoga Nidra"],
    certifications: ["Prenatal Yoga Teacher Training (85 hours)", "Restorative Yoga certificate"],
    years: 10,
    languages: ["English", "Malayalam"],
    featured: true,
    joined: "2026-02-20",
  },
  {
    n: 4,
    name: "Vikram Joshi",
    slug: "vikram-joshi",
    title: "Pranayama & meditation guide",
    bio: "Vikram has studied pranayama and meditation for over fifteen years. His sessions are short, precise and deeply calming, built around breath techniques you can use anywhere: before a meeting, after a long day, or first thing in the morning.",
    specialties: ["Pranayama", "Meditation", "Breathwork", "Stress relief"],
    certifications: ["Advanced Pranayama Teacher Training", "Mindfulness-based stress reduction"],
    years: 15,
    languages: ["English", "Marathi", "Hindi"],
    featured: true,
    joined: "2026-03-01",
  },
  {
    n: 5,
    name: "Sana Sheikh",
    slug: "sana-sheikh",
    title: "Yin & mobility teacher",
    bio: "Sana teaches slow, floor-based Yin classes that release long-held tension in the hips, spine and shoulders. She is joining the faculty to lead upcoming evening batches.",
    specialties: ["Yin", "Mobility", "Flexibility"],
    certifications: ["Yin Yoga Teacher Training (100 hours)"],
    years: 6,
    languages: ["English", "Urdu", "Hindi"],
    featured: false,
    joined: "2026-11-24",
    status: "invited",
  },
];

export const INSTRUCTOR_USERS: UserSummary[] = INSTRUCTOR_SEEDS.map((s) => ({
  id: devId("usr", 100 + s.n),
  name: s.name,
  email: `${s.slug.replace("-", ".")}@example.com`,
  role: "instructor",
  status: s.status ?? "active",
  avatarUrl: null,
  joinedAt: iso(s.joined),
  lastActiveAt: s.status === "invited" ? null : iso("2026-12-07"),
}));

export const INSTRUCTOR_PROFILES: InstructorProfile[] = INSTRUCTOR_SEEDS.map((s) => ({
  id: devId("ins", s.n),
  userId: devId("usr", 100 + s.n),
  slug: s.slug,
  name: s.name,
  title: s.title,
  bio: s.bio,
  specialties: s.specialties,
  certifications: s.certifications,
  yearsExperience: s.years,
  languages: s.languages,
  featured: s.featured,
  avatarUrl: null,
}));

interface StudentSeed {
  name: string;
  city: string;
  level: StudentProfile["experienceLevel"];
  goals: string[];
  joined: string;
  status?: UserSummary["status"];
  phone?: string;
}

const STUDENT_SEEDS: StudentSeed[] = [
  {
    name: "Ananya Rao",
    city: "Bengaluru",
    level: "intermediate",
    goals: ["Flexibility", "Stress relief", "Consistency"],
    joined: "2026-08-18",
    phone: "+919845012345",
  },
  {
    name: "Priya Sharma",
    city: "Pune",
    level: "beginner",
    goals: ["Back pain relief", "Posture"],
    joined: "2026-09-02",
  },
  {
    name: "Rahul Verma",
    city: "Delhi",
    level: "intermediate",
    goals: ["Strength", "Mobility"],
    joined: "2026-07-21",
  },
  {
    name: "Sneha Kulkarni",
    city: "Mumbai",
    level: "beginner",
    goals: ["Prenatal wellbeing"],
    joined: "2026-10-05",
  },
  {
    name: "Aditya Menon",
    city: "Kochi",
    level: "advanced",
    goals: ["Arm balances", "Inversions"],
    joined: "2026-06-14",
  },
  {
    name: "Neha Gupta",
    city: "Jaipur",
    level: "beginner",
    goals: ["Better sleep", "Stress relief"],
    joined: "2026-10-28",
  },
  {
    name: "Karan Malhotra",
    city: "Chandigarh",
    level: "intermediate",
    goals: ["Mobility", "Recovery"],
    joined: "2026-08-09",
  },
  {
    name: "Divya Pillai",
    city: "Chennai",
    level: "beginner",
    goals: ["Prenatal wellbeing", "Breathing"],
    joined: "2026-09-30",
  },
  {
    name: "Siddharth Bose",
    city: "Kolkata",
    level: "intermediate",
    goals: ["Focus", "Breathwork"],
    joined: "2026-07-03",
  },
  {
    name: "Ishita Banerjee",
    city: "Kolkata",
    level: "beginner",
    goals: ["Flexibility"],
    joined: "2026-11-11",
  },
  {
    name: "Farhan Qureshi",
    city: "Hyderabad",
    level: "intermediate",
    goals: ["Strength", "Weight management"],
    joined: "2026-08-25",
  },
  {
    name: "Lakshmi Krishnan",
    city: "Coimbatore",
    level: "advanced",
    goals: ["Meditation", "Pranayama"],
    joined: "2026-05-19",
  },
  {
    name: "Tanvi Desai",
    city: "Ahmedabad",
    level: "beginner",
    goals: ["Posture", "Energy"],
    joined: "2026-11-20",
    status: "invited",
  },
  {
    name: "Nikhil Reddy",
    city: "Hyderabad",
    level: "intermediate",
    goals: ["Running recovery", "Mobility"],
    joined: "2026-09-14",
  },
  {
    name: "Pooja Agarwal",
    city: "Lucknow",
    level: "beginner",
    goals: ["Stress relief"],
    joined: "2026-10-16",
  },
  {
    name: "Amit Chauhan",
    city: "Indore",
    level: "intermediate",
    goals: ["Flexibility", "Core strength"],
    joined: "2026-06-30",
    status: "suspended",
  },
];

export const STUDENTS: StudentProfile[] = STUDENT_SEEDS.map((s, i) => {
  const [first = "", last = ""] = s.name.toLowerCase().split(" ");
  return {
    id: devId("usr", 200 + i + 1),
    name: s.name,
    email: `${first}.${last}@example.com`,
    role: "student",
    status: s.status ?? "active",
    avatarUrl: null,
    joinedAt: iso(s.joined),
    lastActiveAt: s.status === "invited" ? null : iso("2026-12-06"),
    phone: s.phone ?? null,
    city: s.city,
    experienceLevel: s.level,
    goals: s.goals,
  };
});

export const ALL_USERS: UserSummary[] = [
  ADMIN,
  ...INSTRUCTOR_USERS,
  ...STUDENTS.map(
    ({ id, name, email, role, status, avatarUrl, joinedAt, lastActiveAt }): UserSummary => ({
      id,
      name,
      email,
      role,
      status,
      avatarUrl,
      joinedAt,
      lastActiveAt,
    }),
  ),
];

/** Personas used to render each role-area preview. */
export const PERSONAS = {
  student: STUDENTS[0]!,
  instructor: INSTRUCTOR_USERS[0]!,
  admin: ADMIN,
} as const;
