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
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = searchParams.get("q") ?? "";

  const [text, setText] = useState<string>(query);
  const [prevQuery, setPrevQuery] = useState(query);

  // handles cases where user clicks 'Clear Filters', so that the text can clear.
  if (query !== prevQuery) {
    setPrevQuery(query);
    setText(query);
  }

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
