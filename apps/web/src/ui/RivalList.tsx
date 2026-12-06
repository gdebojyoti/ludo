import type { RivalSnapshot } from "@ludo/shared";
import FramedAvatar from "./FramedAvatar";
import { profileMessages } from "./messages";
import PlayerSheet from "./PlayerSheet";
import { useProfileSheet } from "./useProfileSheet";

interface Props {
  rivals: RivalSnapshot[];
}

/** What a Rival is called here: their Player name, unless it has nothing in it to show. */
const nameOf = ({ playerName }: RivalSnapshot) => playerName ?? profileMessages.unnamedPlayer;

// The viewer's Rivals on their own Profile, each with the viewer's record against them, and opening their Profile, if
// it has one.
export default function RivalList({ rivals }: Props) {
  const { sheetRef, chosen, opened, openProfile } = useProfileSheet<RivalSnapshot>();

  const row = (rival: RivalSnapshot) => (
    <>
      {/* Their whole avatar, in the Profile frame they wear. */}
      <span className="flex size-10 flex-none items-center justify-center">
        <FramedAvatar
          playerName={nameOf(rival)}
          avatar={rival.avatar}
          profileFrame={rival.profileFrame}
          className="size-9 text-[15px] font-normal!"
        />
      </span>
      <span className="min-w-0 flex-1 text-[15px] font-semibold wrap-anywhere">{nameOf(rival)}</span>
      <span className="flex-none text-[13px] text-ludo-on-page-muted">
        {profileMessages.record(rival.wins, rival.losses)}
      </span>
    </>
  );

  return (
    <section className="flex flex-col gap-2">
      <h2 className="m-0 text-xs font-bold tracking-[0.12em] text-ludo-on-page-muted uppercase">
        {profileMessages.rivalsHeading}
      </h2>
      {rivals.length === 0
        ? <p className="m-0 text-sm leading-normal text-ludo-on-page-muted">{profileMessages.noRivals}</p>
        : (
            <ul className="m-0 list-none rounded-[18px] border border-ludo-row-line bg-ludo-row px-4 py-1">
              {/* Two Rivals can share a Player name, so they're told apart by their place. */}
              {rivals.map((rival, index) => (
                <li key={index} className="border-ludo-on-page/12 not-first:border-t">
                  {rival.profileRef
                    ? (
                        <button
                          type="button"
                          className="flex w-full cursor-pointer touch-manipulation items-center gap-3 py-2.5 text-left
                            text-ludo-on-page"
                          onClick={() => openProfile(rival)}
                        >
                          {row(rival)}
                        </button>
                      )
                    : <div className="flex items-center gap-3 py-2.5">{row(rival)}</div>}
                </li>
              ))}
            </ul>
          )}
      {chosen?.profileRef && (
        <PlayerSheet
          ref={sheetRef}
          player={{ profileRef: chosen.profileRef }}
          opened={opened}
          playerName={nameOf(chosen)}
          signedIn
          isOwn={false}
        />
      )}
    </section>
  );
}
