import { Coffee, Utensils, Lightbulb, Heart, ShoppingBag } from "lucide-react";
import type { Category } from "@/lib/types";
export function QuestIcon({
  category,
  size = 22,
}: {
  category: Category;
  size?: number;
}) {
  const Icon =
    {
      coffee: Coffee,
      food: Utensils,
      date: Heart,
      surprise: Lightbulb,
      errand: ShoppingBag,
    }[category] || Lightbulb;
  return <Icon size={size} strokeWidth={1.7} />;
}
