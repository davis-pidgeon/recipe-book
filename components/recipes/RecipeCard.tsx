import Link from "next/link";
import type { Recipe, Tag } from "@prisma/client";

export default function RecipeCard({ recipe }: { recipe: Recipe & { tags: Tag[] } }) {
  const hasNutrition =
    recipe.estCalories !== null ||
    recipe.estProteinG !== null ||
    recipe.prepTimeMinutes !== null ||
    Boolean(recipe.fuelTier);

  return (
    <Link href={`/recipes/${recipe.id}`} className="block rounded-2xl border-l-8 border-canyon bg-card p-4">
      <p className="font-bold">{recipe.title}</p>
      {recipe.tags.length > 0 && (
        <p className="text-sm text-ink/60">{recipe.tags.map((t) => t.name).join(" · ")}</p>
      )}
      {hasNutrition && (
        <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-bold">
          {recipe.fuelTier && (
            <span className="rounded-full bg-olive/20 px-2.5 py-0.5 text-ink">
              {recipe.fuelTier}
            </span>
          )}
          {recipe.prepTimeMinutes !== null && (
            <span className="rounded-full bg-buttercream/60 px-2.5 py-0.5 text-ink">
              {recipe.prepTimeMinutes}m
            </span>
          )}
          {recipe.estCalories !== null && (
            <span className="rounded-full bg-sky/20 px-2.5 py-0.5 text-ink">
              {recipe.estCalories} kcal
            </span>
          )}
          {recipe.estProteinG !== null && (
            <span className="rounded-full bg-canyon/15 px-2.5 py-0.5 text-canyon">
              {recipe.estProteinG}g P
            </span>
          )}
        </div>
      )}
    </Link>
  );
}
