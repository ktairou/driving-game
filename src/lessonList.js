// The driving school's lessons (lessons.js), all in Britain, in and round
// Kingsford. `via`: the places the route goes through, as [road id, sample],
// "park" (Kingsford's car park, on the road in front of it) or [x, z].
// `more`: one on a single stretch of road (lessonMore.js).
export const LESSONS = [
  { id: "start", name: "Moving off and stopping", what: "Look, signal, go, and an emergency stop", at: ["britain", 1620, 1] },
  { id: "lane", name: "Steering and bends", what: "Stay in your lane on a twisty hill road", via: [["britainNorthHills", 60], ["britainNorthHills", 440]], lane: true, intro: "This lesson is about steering. In Britain we drive on the left. Keep the white dot in the middle of the bar, and slow down before the bends." },
  { id: "junctions", name: "Turning at junctions", what: "Signals, traffic lights and five turns in town", via: [["britain", 1945], [-480, -75], [-330, -148], [-260, 0]], intro: "Today we turn left and right in town. Before every turn: signal, slow down, then steer. Stop if the light is red." },
  { id: "roundabouts", name: "Roundabouts", what: "Pick the right exit, twice", via: [["britain", 1480], ["britainHills", 200], ["britainSouthEast", 90]], intro: "Let's do roundabouts. Slow down, signal, and go round to the left. I'll tell you which exit to take." },
  { id: "motorway", name: "Joining a motorway", what: "Speed up, merge in, and leave again", via: [["britainSouthEast", 300], ["britainHills", 120]], intro: "Time for the motorway. We speed up on the slip road, so we're as fast as the other cars when we join them." },
  { id: "parking", name: "Parking", what: "Forwards into a bay, then backwards", park: true },
  { id: "parallel", name: "Parking between two cars", what: "Backwards into a space by the kerb", more: true },
  { id: "hill", name: "Hill starts", what: "Set off up a hill without rolling back", more: true },
  { id: "night", name: "Driving at night", what: "See what's coming in the dark", more: true },
  { id: "rain", name: "Rain and fog", what: "Stop on a wet road, and keep a safe gap", more: true },
  { id: "overtake", name: "Overtaking", what: "Get safely past a slow truck", more: true },
  { id: "works", name: "Road works", what: "Move over when your lane is closed", more: true },
  { id: "lanes", name: "Changing lanes", what: "Look, signal, move, on the motorway", more: true },
  { id: "ambulance", name: "Letting an ambulance past", what: "Hear the siren? Get out of its way", more: true },
  { id: "test", name: "Driving test", what: "Everything together. Pass it to get your licence", test: true, via: [["britainSouthEast", 300], ["britainHills", 130], [-300, 0], "park"], intro: "Hello. This is your driving test. I'll tell you where to go, but I won't help. Drive safely, and good luck." },
];

// What can go wrong: the name on the score card, and what the teacher says.
// `serious`: fails the driving test on its own.
export const FAULTS = {
  red: { name: "Went through a red light", say: "That light was red! Always stop for red.", serious: true },
  crash: { name: "Crashed", say: "Ouch! Are you all right? Leave more room next time.", serious: true },
  ring: { name: "Wrong way round a roundabout", say: "We're going the wrong way round! Turn round when it's safe.", serious: true },
  bump: { name: "Bumped something", say: "Careful, we touched something there." },
  side: { name: "Wrong side of the road", say: "We're on the wrong side. Move back to the left." },
  road: { name: "Drove off the road", say: "Oops, we're off the road. Steer gently back on." },
  lane: { name: "Out of your lane", say: "We're drifting out of our lane. Small turns of the wheel." },
  signal: { name: "Forgot to signal", say: "Don't forget to signal before you turn." },
  fast: { name: "Too fast into a turn", say: "That was a bit fast. Slow down before the turn." },
  slow: { name: "Joined the motorway too slowly", say: "We were too slow there. Speed up on the slip road." },
  missed: { name: "Missed a turning", say: "We missed that one. Never mind, I've found another way." },
  stop: { name: "Stopped too late", say: "That was a little too far. Start braking sooner." },
  bay: { name: "Not straight in the bay", say: "" },
  look: { name: "Didn't look behind first", say: "Always look behind before you move over." },
  close: { name: "Too close to the one in front", say: "We're too close! Slow down, and leave a gap." },
  roll: { name: "Rolled back on a hill", say: "We rolled back! Hold BRAKE, press GAS, then let go of BRAKE." },
  cone: { name: "Hit a cone", say: "Oops, that was a cone!" },
  late: { name: "Moved over too late", say: "Our lane has run out! Move over sooner next time." },
  works: { name: "Too fast through road works", say: "Slow down. People could be working here." },
  block: { name: "Got in the ambulance's way", say: "It can't get past! Move over to the left." },
};
export const ALLOWED = 5; // small faults you can have in the test and still pass
