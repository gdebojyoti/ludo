import Leaderboard from "./Leaderboard";
import { tabMessages } from "./messages";
import TabScreen from "./TabScreen";

interface Props {
  /** Whether the Player is signed in to an Account; undefined until the server says. */
  signedIn: boolean | undefined;
  onBack: () => void;
}

// The Leaderboard tab, on phones. The viewer's own place, below the top Accounts, or a Guest's offer of an Account,
// sticks just above the tabs, 64px tall. On desktop, it opens in a dialog instead (LeaderboardButton.tsx).
export default function LeaderboardScreen({ signedIn, onBack }: Props) {
  return (
    <TabScreen title={tabMessages.tabs.leaderboard} onBack={onBack}>
      {/* Mounted as the tab opens, so it asks for the Leaderboard each time. */}
      <Leaderboard signedIn={signedIn} opened={1} stuckAt="bottom-16 xl:bottom-0" />
    </TabScreen>
  );
}
