import { Spinner } from "@/components/Spinner";

export function LoadingState(_props: { message?: string }) {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Spinner size={38} />
    </div>
  );
}
