export type Role = "dispatcher" | "player";
export type QuestStatus = "available" | "in_progress" | "completed";
export type Category = "coffee" | "food" | "date" | "surprise" | "errand";
export type Profile = {
  id: string;
  name: string;
  role: Role;
  couple_id: string | null;
  latitude: number | null;
  longitude: number | null;
  location_updated_at: string | null;
  sharing_location: boolean;
};
export type Quest = {
  id: string;
  couple_id: string;
  title: string;
  description: string;
  category: Category;
  reward: number;
  status: QuestStatus;
  location_name: string;
  maps_url?: string | null;
  latitude: number | null;
  longitude: number | null;
  created_at: string;
  completed_at: string | null;
  created_by: string;
};
export const categories: { id: Category; label: string }[] = [
  { id: "coffee", label: "Coffee run" },
  { id: "food", label: "Food & treats" },
  { id: "date", label: "Quality time" },
  { id: "surprise", label: "Little surprise" },
  { id: "errand", label: "Everyday hero" },
];

export const placeKinds = {
  favorite: "Favorite spot",
  date: "Date idea",
  plan: "Plan",
  memory: "Memory",
} as const;

export type PlaceInput = {
  kind: keyof typeof placeKinds;
  title: string;
  note: string;
  latitude: number | null;
  longitude: number | null;
  occurred_on?: string | null;
  location_name?: string;
  maps_url?: string | null;
  photos?: string[];
  quest_id?: string | null;
};

export type Place = PlaceInput & { id: string; couple_id: string };

export type DateRecord = {
  occurred_on: string;
  note: string;
};
