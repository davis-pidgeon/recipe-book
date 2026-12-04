import { notFound } from "next/navigation";
import Link from "next/link";
import { getRecipe } from "@/lib/recipes/queries";
import ScaleControl from "@/components/recipes/ScaleControl";
import AddToPlanButton from "@/components/recipes/AddToPlanButton";

export default async function RecipeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const recipe = await getRecipe(id);
  if (!recipe) notFound();

  return (
    <div className="mx-auto max-w-3xl p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl text-canyon">{recipe.title}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <AddToPlanButton recipeId={recipe.id} recipeTitle={recipe.title} />
          <Link href={`/recipes/${recipe.id}/edit`} className="rounded-full border-2 border-buttercream px-3 py-1">
            Edit
          </Link>
        </div>
      </div>

      {recipe.tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {recipe.tags.map((tag) => (
            <span key={tag.id} className="rounded-full bg-sky/20 px-3 py-1 text-sm text-ink/80">
              {tag.name}
            </span>
          ))}
        </div>
      )}

      {(recipe.mealType ||
        recipe.fuelTier ||
        recipe.prepTimeMinutes !== null ||
        recipe.servingUnit ||
        recipe.estCalories !== null ||
        recipe.estProteinG !== null ||
        recipe.estCarbsG !== null ||
        recipe.modularCarb) && (
        <section
          aria-label="Nutrition & Fuel Info"
          className="mt-4 rounded-2xl border-2 border-buttercream bg-card p-4"
        >
          <p className="text-xs font-bold uppercase tracking-wide text-ink/60">
            Nutrition &amp; Planner Attributes
          </p>
          <div className="mt-2 flex flex-wrap gap-2 text-sm">
            {recipe.mealType && (
              <span className="rounded-full bg-buttercream/60 px-3 py-1 font-bold text-ink">
                {recipe.mealType}
              </span>
            )}
            {recipe.fuelTier && (
              <span className="rounded-full bg-olive/20 px-3 py-1 font-bold text-ink">
                {recipe.fuelTier}
              </span>
            )}
            {recipe.prepTimeMinutes !== null && (
              <span className="rounded-full bg-buttercream/50 px-3 py-1 font-bold text-ink">
                {recipe.prepTimeMinutes} min prep
              </span>
            )}
            {recipe.estCalories !== null && (
              <span className="rounded-full bg-sky/20 px-3 py-1 font-bold text-ink">
                {recipe.estCalories} kcal
              </span>
            )}
            {recipe.estProteinG !== null && (
              <span className="rounded-full bg-canyon/15 px-3 py-1 font-bold text-canyon">
                {recipe.estProteinG}g protein
              </span>
            )}
            {recipe.estCarbsG !== null && (
              <span className="rounded-full bg-sky/15 px-3 py-1 font-bold text-ink">
                {recipe.estCarbsG}g carbs
              </span>
            )}
            {recipe.servingUnit && (
              <span className="rounded-full border border-buttercream px-3 py-1 text-ink/80">
                Serving: {recipe.servingUnit}
              </span>
            )}
            {recipe.modularCarb && (
              <span className="rounded-full bg-olive/15 px-3 py-1 font-bold text-ink">
                Modular carb
              </span>
            )}
          </div>
        </section>
      )}

      <section className="mt-4">
        <h2 className="text-xl">Ingredients</h2>
        <ScaleControl recipeId={recipe.id} servings={recipe.servings} ingredients={recipe.ingredients} />
      </section>

      <section className="mt-6">
        <h2 className="text-xl">Instructions</h2>
        <p className="mt-2 whitespace-pre-wrap leading-8">{recipe.instructions}</p>
      </section>

      {recipe.notes && (
        <section className="mt-6">
          <h2 className="text-xl">Notes</h2>
          <p className="mt-2 whitespace-pre-wrap">{recipe.notes}</p>
        </section>
      )}
    </div>
  );
}
