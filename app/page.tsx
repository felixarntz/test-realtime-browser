import { RealtimeDemo } from "@/components/realtime-demo";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex w-full max-w-3xl flex-1 flex-col items-center justify-center bg-white px-16 py-32 dark:bg-black">
        <h1 className="mb-8 font-semibold text-2xl text-zinc-900 dark:text-zinc-50">
          Realtime AI
        </h1>
        <RealtimeDemo />
      </main>
    </div>
  );
}
