/** Every simulation the Sim block can load, with its default goal. */
export const SIMS = {
  broadcast: {
    title: "The arena and the broadcast",
    goal: "Make client A show a coin count the server does not have, then let the server's next broadcast correct it.",
  },
  "vector-playground": {
    title: "The vector playground",
    goal: "Put the player exactly 12.00 studs from the coin on a diagonal, then step the drone until it stops 3 studs short.",
  },
  "udim2-phone": {
    title: "The UDim2 phone",
    goal: "Resize the device until the shop panel touches the screen edge, then fix it with a UIScale clamp or a scale-based size.",
  },
  "pathfinding-grid": {
    title: "The pathfinding grid",
    goal: "Drop a crate on the crawler's path while it walks, and watch it re-path around the crate without walking back to the start.",
  },
  "datastore-race": {
    title: "The DataStore race",
    goal: "Lose a coin with SetAsync, then stop it with UpdateAsync and a session lock.",
  },
  "teleport-flow": {
    title: "The teleport flow",
    goal: "Send a group of four to one reserved yard server, make one teleport fail, and retry it so the fourth player lands in the same server.",
  },
  "matchmaking-queue": {
    title: "The matchmaking queue",
    goal: "Fill the queue from two lobby servers, crash the matcher before it removes the tickets, and see them come back; then drop the match-ready message and watch the polling backup teleport the stragglers.",
  },
  "terminal-sandbox": {
    title: "The terminal sandbox",
    goal: "Move around a pretend Beacon Yard folder with pwd, ls and cd, in PowerShell or zsh.",
  },
  "git-graph": {
    title: "The Git graph",
    goal: "Make commits and branches in a pretend repository and watch the commit graph grow.",
  },
  "hit-feel-bench": {
    title: "The hit feel bench",
    goal: "Land a juiced hit with hit stop between 40 and 80 ms, then turn on Reduced motion and land a hit with no shake or hit stop that still reads clearly.",
  },
  "lag-rewind": {
    title: "The lag and rewind yard",
    goal: "At 150 ms of ping or more, land a hit that only the rewound check accepts; then swing at 600 ms and watch the MAX_REWIND clamp reject it.",
  },
  "economy-bathtub": {
    title: "The economy bathtub",
    goal: "Change the faucets and drains until all three player types end 30 days inside their target bands.",
  },
} as const;

export type SimName = keyof typeof SIMS;

export function isSimName(name: string): name is SimName {
  return Object.hasOwn(SIMS, name);
}

/** Props every simulation component receives. */
export interface SimComponentProps {
  preset?: string;
  /** The goal text the lesson passed (a sim may start differently per goal). */
  goal?: string;
  /** Called once when the learner reaches the goal. */
  onGoal: () => void;
}
