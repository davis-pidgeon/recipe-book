import HeroIllustration from "@/components/ui/HeroIllustration";
import LoginForm from "@/components/auth/LoginForm";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-cream p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      <div className="w-full max-w-sm text-center">
        <HeroIllustration />
        <h1 className="text-4xl text-canyon">Recipe Book</h1>
        <p className="mt-2 text-ink/70">
          Welcome back — let’s see what’s cooking.
        </p>
        <LoginForm />
      </div>
    </main>
  );
}
