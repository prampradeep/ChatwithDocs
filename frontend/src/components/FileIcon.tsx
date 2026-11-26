import { File, FileCode, FileSpreadsheet, FileText, FileType } from "lucide-react";
import { cn } from "@/lib/utils";

const colors: Record<string, string> = {
  pdf: "text-red-500",
  docx: "text-sky-500",
  csv: "text-emerald-500",
  md: "text-violet-500",
  txt: "text-zinc-500",
  html: "text-orange-500",
  htm: "text-orange-500",
  json: "text-amber-500",
};

export default function FileIcon({ type, className }: { type: string; className?: string }) {
  const Icon =
    type === "pdf" || type === "docx"
      ? FileText
      : type === "csv"
        ? FileSpreadsheet
        : type === "html" || type === "htm" || type === "json"
          ? FileCode
          : type === "md" || type === "txt"
            ? FileType
            : File;
  return <Icon className={cn("size-4 shrink-0", colors[type] ?? "text-zinc-400", className)} />;
}
