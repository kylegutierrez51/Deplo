"use client";

import defaultStyles from "./search-input.module.css";
import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

interface SearchInputProps {
  placeholder: string;
  styles?: Record<string, string>; // Approvals, Webhooks, Run Detail  //
}

export default function SearchInput({
  placeholder,
  styles = defaultStyles,
}: SearchInputProps) {
  const [text, setText] = useState<string>("");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setText(e.target.value);

    const params = new URLSearchParams(searchParams.toString());
    params.delete("page"); // start from 1st page
    if (e.target.value === "") params.delete("q");
    else params.set("q", e.target.value);

    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  };

  return (
    <div className={styles["input-group"]}>
      <ion-icon name="search-outline"></ion-icon>
      <input
        type="text"
        placeholder={placeholder}
        value={text}
        onChange={handleChange}
      />
    </div>
  );
}
