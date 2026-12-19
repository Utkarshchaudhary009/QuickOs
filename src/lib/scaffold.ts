export type ScaffoldCopy = {
  heading: string;
  tagline: string;
};

export function getScaffoldCopy(): ScaffoldCopy {
  return {
    heading: "QuickOS",
    tagline: "Turn a hosted Linux runtime into a ready-to-use dev machine.",
  };
}
