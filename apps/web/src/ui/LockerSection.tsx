import { use, useRef, useState } from "react";
import { Award, ChevronRight } from "lucide-react";
import { isTitleId, type LockerSnapshot } from "@ludo/shared";
import Avatar from "./Avatar";
import { lockerParts, nameOf, wearing, wornIn, type LockerPart } from "./locker";
import LockerSheet from "./LockerSheet";
import { lockerMessages } from "./messages";
import ProfileFrame, { framedAvatarLook } from "./ProfileFrame";
import { ProfilesContext } from "./profiles";
import { seatView } from "./seatView";

interface Props {
  playerName: string;
  locker: LockerSnapshot;
  /** Keeps a change to what the Player wears, once the server has. */
  onChange: (locker: LockerSnapshot) => void;
}

// The Locker (#86), on a signed-in Player's own Profile: "Customise your look", a row for each part of their look they
// can change, showing what they wear. Tapping one opens its sheet (LockerSheet.tsx), where they pick something else.
export default function LockerSection({ playerName, locker, onChange }: Props) {
  const requests = use(ProfilesContext);
  const sheetRef = useRef<HTMLDialogElement>(null);
  const [openPart, setOpenPart] = useState<LockerPart>("title");
  const avatar = locker.equipped.avatar ?? null;

  const open = (part: LockerPart) => {
    setOpenPart(part);
    sheetRef.current?.showModal();
  };

  /** Asks the server to have the Player wear this for the part, and keeps it if it did. Resolves to whether it did. */
  const wear = async (part: LockerPart, id: string | null) => {
    if (!requests) return false;
    const worn = part === "title"
      ? id === null || isTitleId(id) ? await requests.showTitle(id) : false
      : await requests.equipCosmetic(part, id);
    if (worn) onChange(wearing(part, id, locker));
    return worn;
  };

  const icon = (part: LockerPart) => {
    switch (part) {
      case "title":
        return (
          <span
            className="flex size-8 items-center justify-center rounded-[10px] bg-ludo-accent-light/14
              text-ludo-accent-light"
          >
            <Award size={18} aria-hidden />
          </span>
        );
      case "avatar":
        return <Avatar playerName={playerName} art={avatar} colours={seatView(0)} className="size-8 text-[13px]" />;
      case "profileFrame": {
        const frame = wornIn("profileFrame", locker);
        return (
          <span className="relative flex size-[34px] items-center justify-center">
            <Avatar
              playerName={playerName}
              art={avatar}
              colours={seatView(0)}
              className={`size-6 border-[1.5px]! text-[10px] ${framedAvatarLook(frame)}`}
            />
            {frame !== null && <ProfileFrame cosmeticId={frame} />}
          </span>
        );
      }
    }
  };

  return (
    <section className="flex flex-col gap-2">
      <h2 className="m-0 text-xs font-bold tracking-[0.12em] text-ludo-on-page-muted uppercase">
        {lockerMessages.heading}
      </h2>
      <div className="rounded-[18px] border border-ludo-row-line bg-ludo-row px-3.5 py-0.5">
        {lockerParts.map((part) => {
          const worn = wornIn(part, locker);
          return (
            <button
              key={part}
              type="button"
              className="flex w-full cursor-pointer items-center gap-3 border-t border-ludo-on-page/12 py-2.5 text-left
                first:border-t-0"
              onClick={() => open(part)}
            >
              <span className="flex size-9 flex-none items-center justify-center">{icon(part)}</span>
              <span className="flex min-w-0 flex-1 flex-col gap-px">
                <span className="text-xs text-ludo-on-page-muted">{lockerMessages.parts[part]}</span>
                <span className="truncate text-sm font-bold">
                  {(worn !== null && nameOf(part, worn)) || lockerMessages.defaults[part]}
                </span>
              </span>
              <ChevronRight size={20} className="flex-none text-ludo-on-page-muted" aria-hidden />
            </button>
          );
        })}
      </div>
      <LockerSheet
        ref={sheetRef}
        part={openPart}
        playerName={playerName}
        locker={locker}
        onWear={(id) => wear(openPart, id)}
      />
    </section>
  );
}
