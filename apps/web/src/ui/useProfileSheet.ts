import { useEffect, useRef, useState } from "react";

/**
 * One Player's sheet (PlayerSheet.tsx) shared by a whole list of Accounts, such as the Leaderboard. `openProfile` opens
 * it for one of them, which is then `chosen`.
 */
export const useProfileSheet = <Listed>() => {
  const sheetRef = useRef<HTMLDialogElement>(null);
  const [chosen, setChosen] = useState<Listed>();
  // How many times it has been opened, so it asks for the Profile again each time.
  const [opened, setOpened] = useState(0);

  // Once the sheet has the one chosen, it's opened.
  useEffect(() => {
    if (opened > 0) sheetRef.current?.showModal();
  }, [opened]);

  const openProfile = (listed: Listed) => {
    setChosen(listed);
    setOpened((times) => times + 1);
  };

  return { sheetRef, chosen, opened, openProfile };
};
