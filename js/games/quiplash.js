// Quiplash: the screens. The rules live in js/engines/quiplash.js, which the online server runs, so every player writes
// and votes on their own phone, answers stay secret until the reveal, and a player who drops out is played for.
import { el, store, shuffle } from "../ui.js";
import { icons } from "../icons.js";
import { makeGame, turnBanner, podium } from "../gamekit.js";
import * as Q from "../engines/quiplash.js";
import { isNew } from "../fx.js";

const PROMPTS = [
  "The worst thing to find floating in the lake",
  "A terrible name for a boat",
  "Something you shouldn't bring to a camping trip",
  "What mosquitoes discuss when they swarm you",
  "The most awkward thing to say while sharing a cozy tent",
  "A funny warning sign to install on the lake dock",
  "The real reason the cabin has no Wi-Fi",
  "The absolute worst flavor of toasted marshmallow",
  "A name for a fish that is definitely lying to you",
  "A terrible chore to be assigned at the lake house",
  "What the bear is thinking when it looks in your cabin window",
  "A cheesy pick-up line for a park ranger",
  "The best thing to use as a paddle when you lose yours",
  "Something you don't want to hear from your canoe partner",
  "The title of a comedy movie set at a cozy lake cabin",
  "A ridiculous rule to add to cabin board games",
  "The worst excuse for why you didn't catch any fish",
  "What actually happens at 2 AM in the cabin loft",
  "A funny name for a squirrel gang",
  "The secret ingredient in the campfire stew",
  "Something you shouldn't wear to go swimming in the lake",
  "The worst thing to hear from the woods at night",
  "A warning label that should be on a can of bug spray",
  "A funny name for a lake monster",
  "The worst way to wake up someone in a sleeping bag",
  "A bad topic for a campfire story",
  "What sunscreen smells like to a sunburned person",
  "The most useless item to bring on a wilderness hike",
  "A strange thing to find inside a hollow log",
  "The real reason they call it 'roughing it'",
  "The worst thing to accidentally send to the family group chat instead of a meme",
  "A highly sophisticated loon call delivered with dead-eyed seriousness",
  "The worst song for a dentist to hum while drilling your teeth",
  "A funny name for a high-end luxury brand that only sells mud",
  "What the lawnmower is secretly whispering to the grass",
  "The awkward thing your dog does while making direct eye contact with you",
  "A terrible slogan for a gourmet restaurant that serves cold, raw hotdogs",
  "What the cabin raccoon writes in its tiny diary at night",
  "A sibling's reaction when they realize you took the last slice of pizza",
  "The worst thing to say during a quiet moment in a library",
  "A name for a smartphone app designed exclusively for grumpy cats",
  "What plants are actually thinking when you forget to water them",
  "A terrible theme for a high school prom",
  "The worst thing to find inside your hiking boot before putting it on",
  "Something you shouldn't say during a corporate presentation",
  "A funny name for a superhero whose only power is finding lost socks",
  "The absolute worst time to experience a sudden sneeze",
  "What the refrigerator is secretly thinking when you open it for the tenth time",
  "A ridiculous excuse for being late to a virtual meeting",
  "The worst item to use as a makeshift bookmark",
  "Something that would make everyone instantly leave a hot tub",
  "A terrible name for a new brand of ultra-sour candy",
  "What happens when you let your dad pick out your haircut",
  "The worst thing to write in a professional thank-you card",
  "A funny name for a pet squirrel that behaves like a guard dog",
  "What you shouldn't whisper to the person sitting next to you on a plane",
  "A terrible theme for a child's birthday party",
  "The most awkward thing to say after accidentally walking into the wrong restroom",
  "What you shouldn't say when meeting the leader of a small country",
  "A funny name for a luxury hotel that is actually just a wet cardboard box",
  "The worst thing to find at the bottom of your morning coffee mug",
  "Something you shouldn't say to a police officer who just pulled you over",
  "A terrible name for a new baby food flavor",
  "What the Wi-Fi router is secretly thinking when the internet goes down",
  "A funny excuse for why you didn't do the dishes",
  "The worst thing to hear from your GPS navigator while driving at night",
  "Something you shouldn't bring to a high-stakes job interview",
  "A ridiculous fashion trend that will definitely start next year",
  "What the toaster is thinking when you toast a slice of bread on maximum heat",
  "The absolute worst song to play at a wedding reception",
  "A funny name for a penguin gang in Antarctica",
  "The worst thing to say to someone who just finished running a marathon",
  "Something you shouldn't do during a quiet moment of a movie",
  "A terrible name for a new line of activewear",
  "What the moon is secretly thinking when people look at it through telescopes",
  "A ridiculous reason to call an emergency family meeting",
  "The worst thing to discover inside a luxury gift bag",
  "Something that would make a librarian instantly lose their calm",
  "A funny name for a tiny bird with a very loud voice",
  "What you shouldn't say when someone shows you their new pet lizard",
  "A terrible flavor for a new brand of toothpaste",
  "What the couch is thinking when you drop a potato chip down the cushions",
  "A ridiculous excuse for why you forgot your sibling's birthday",
  "The worst thing to say during a formal dinner party",
  "Something you shouldn't do while standing in a very long line",
  "A funny name for a very lazy squirrel",
  "What the trees are secretly saying to each other during a heavy windstorm",
  "A terrible theme for a community garden",
  "The worst thing to find inside your sleeping bag before sliding in",
  "Something you shouldn't say to a personal trainer on your first day",
  "A funny name for a small dog that thinks it is a grizzly bear",
  "What the ocean is thinking when people build sandcastles on the beach",
  "A ridiculous reason to skip a family vacation",
  "The worst thing to hear when you turn on a new electronic device",
  "Something that would make a tour guide instantly abandon the group",
  "A funny name for a bird that refuses to fly and only walks",
  "What you shouldn't say when someone asks for your honest opinion on their art",
  "A terrible flavor for a gourmet popcorn brand",
  "What the alarm clock is thinking when you hit the snooze button for the fifth time",
  "A ridiculous excuse for why you are wearing sunglasses indoors",
  "A beaver in a tuxedo trying to negotiate a corporate merger",
  "A T-Rex struggling to make a hotel bed with its tiny arms",
  "The most awkward thing to say when you get stuck in a elevator silence",
  "A looksmaxxing brain surgeon explaining a procedure using Gen-Z slang",
  "The real reason the spooky Victorian ghost refuses to haunt your kitchen",
  "A fancy Michelin-star chef reacting to a TikTok rizz party menu",
  "What a sleeping bag monster is actually doing with all your missing socks",
  "A highly sophisticated squirrel giving a TED Talk on acorn hoard strategy",
  "A terrible excuse for why you brought a leaf blower to a first date",
  "The worst thing to hear from the person sitting next to you at a classical concert",
  "A funny name for an influencer who only does silent screaming videos",
  "What a houseplant is plotting when it stares at you from the windowsill",
  "The awkward moment when you realize you've been waving at a stranger for three minutes",
  "A pretentious sommelier describing the delicate notes of canned hot dog water",
  "The absolute worst song choice for a dramatic exit from a room",
  "A ridiculous title for a self-help book written by a very dramatic golden retriever",
  "The secret ingredient that makes the spooky cabin stew taste like copper",
  "A terrible slogan for an upscale retirement home for retired supervillains",
  "The most embarrassing thing to have projected on the screen during a Zoom meeting",
  "What you shouldn't say to the flight attendant when they ask if you want the chicken or beef",
  "A funny name for a haunted Victorian doll that just wants to play board games",
  "The most stressful way to unload the dishwasher while everyone is watching",
  "A luxury fashion brand that sells nothing but oversized, wet cardboard boxes",
  "What the spider in the corner of your bathroom is actually planning",
  "A terrible name for a petting zoo that only has slightly irritated geese",
  "The real reason your smart fridge is refusing to open its door",
  "The most awkward thing to ask a ghost during a midnight seance",
  "A ridiculous explanation for why you have a bag of frozen peas taped to your head",
  "A fancy opera singer trying to order a crunchwrap supreme at the drive-thru",
  "What the gargoyle on the cathedral roof is thinking about your outfit",
  "The absolute worst thing to say right after a beautiful violin solo",
  "A funny name for a wellness retreat where you just complain for three days",
  "The real reason you should never invite a woodland fairy to a brunch buffet",
  "What the dust bunnies under your bed are whispering about your cleaning habits",
  "A highly dramatic raccoon reciting Shakespeare on a dumpster",
  "The worst possible excuse for why you are wearing a snorkeling mask in a bank",
  "Something you should never say when someone shows you their newborn baby",
  "A funny name for a startup that delivers organic dirt to your door",
  "The awkward silence that follows a terrible high-five attempt",
  "A posh gentleman trying to explain the rules of a TikTok challenge",
  "What the ghost of a Victorian child thinks of modern energy drinks",
  "A terrible name for a new roller coaster that is actually very slow",
  "The worst thing to discover written in the guestbook of a remote cabin",
  "What the pigeons in the park are secretly plotting against the local baker",
  "A highly specific instruction manual for assembling a very wobbly chair",
  "The most pretentious way to describe eating a slice of cheap pizza",
  "A funny name for a support group for people who hate small talk",
  "The real reason why the ancient mummy refuses to leave its sarcophagus",
  "Something you shouldn't do while trying to impress a professional skateboarder",
  "A terrible thing to say to the barber who just completely ruined your hair",
  "A funny name for a luxury cruise ship that never leaves the harbor",
  "What the local frogs are chanting at the edge of the lake at 3 AM",
  "The most awkward thing to find in your pocket during a high-stakes poker game",
  "A ridiculous excuse for why you brought a live chicken to a board meeting",
  "What a very polite vampire says before biting your neck",
  "A high-fashion runway model wearing a literal garbage bag and looking smug",
  "The worst possible song to hum while walking through a dark, misty forest",
  "A funny name for a superhero whose only ability is making toast perfectly brown",
  "What the grocery store checkout scanner is thinking when it refuses to scan your item",
  "A terrible name for an artisanal cheese that smells like gym socks",
  "The most awkward thing to say when you accidentally bump shopping carts with a stranger",
  "What the ancient trees in the woods are gossiping about you",
  "A highly sophisticated loon trying to explain the stock market",
  "The worst thing to find inside a spooky wooden chest in the attic",
  "A funny name for a tiny pocket-sized dragon that only breathes sparks",
  "The real reason the lawnmower is refusing to start on a Saturday morning",
  "Something you shouldn't whisper to your horse before a race",
  "A terrible theme for a high-end luxury cocktail bar",
  "What the ghost in your attic is writing on the dusty window pane",
  "A funny name for a pet cat that behaves like an elite tactical soldier",
  "The awkward moment when you realize your microphone was unmuted during a yawn",
  "A classy butler delivering a bag of fast food on a silver platter",
  "What the crows are thinking when they watch you struggle with your umbrella",
  "The worst possible excuse for why you have a pumpkin on your head",
  "A funny name for a very bad pirate ship",
  "The most pretentious way to complain about a slightly drafty room",
  "What a sleeping bag monster thinks about your choice of pajamas",
  "A terrible thing to hear from your pilot right before takeoff",
  "A ridiculous fashion trend that involves wearing kitchen utensils",
  "What the squirrel is planning to do with the car keys it just stole",
  "A funny name for a gourmet restaurant that only serves cereal",
  "The worst thing to say during a quiet moment in a crowded elevator",
  "A highly sophisticated dog analyzing the vintage of a puddle",
  "The real reason the creepy portrait's eyes are moving",
  "Something you shouldn't say to a ghost who is trying to haunt you",
  "A terrible name for a new brand of sparkling water",
  "What the microwave is thinking when you heat up fish in the office breakroom",
  "A funny name for a penguin trying to pass as a waiter at a fancy gala",
  "The most awkward thing to happen during a serious hand-shake",
  "What the forest spirits are whispering to the lost hikers",
  "A pretentious artist describing their painting of a single wet noodle",
  "The worst thing to discover at the bottom of a fancy pool",
  "A funny name for a detective agency run entirely by owls",
  "A ridiculous excuse for why you have green paint all over your face",
  "What the moon says to the sun when they pass each other",
  "The absolute worst choice of music for a dramatic sword fight",
  "A terrible slogan for an organic vegetable farm",
  "Something you shouldn't do when meeting a giant forest troll",
  "A funny name for a haunted grandfather clock that is always late",
  "What the dishwasher is thinking when you load it completely wrong",
  "A highly dramatic squirrel swooning on a park bench",
  "The worst thing to find inside your vintage leather jacket",
  "A posh British aristocrat trying to explain a rap battle",
  "What the ghost of a Victorian maid thinks of your vacuum cleaner",
  "A terrible name for a luxury mattress brand",
  "The most awkward thing to say when you forget someone's name mid-sentence",
  "A funny name for an octopus that is trying to play the drums",
  "What the mushrooms in the damp woods are secretly discussing",
  "A ridiculous excuse for why you brought a metal detector to a wedding",
  "The absolute worst song to sing during a quiet mountain hike",
  "A terrible theme for an upscale fashion show",
  "What the fireplace is thinking when you throw damp wood onto it",
  "A funny name for a guard dog that is easily bribed with cheese",
  "Something you shouldn't whisper to the person in the middle seat on a long flight",
  "The most pretentious description of a simple peanut butter sandwich",
  "What the spooky owls are actually saying when they hoot at midnight",
  "A funny name for an elite secret society that meets in a basement laundry room",
  "The worst thing to find floating in your elegant afternoon tea",
  "A ridiculous fashion trend that requires wearing three hats at once",
  "What the raccoon thinks of your outdoor patio furniture",
  "A terrible name for an artisanal hot sauce",
  "The most awkward thing to say after a long, intense silence on a video call",
  "A highly dramatic beaver complaining about the quality of the local birch",
  "What the ghost in the basement does when you aren't looking",
  "A funny name for a wizard who only knows parlor tricks",
  "The real reason the ancient stone circle is glowing at night",
  "Something you shouldn't do during a highly formal tea ceremony",
  "A terrible excuse for why you are late to a medieval tournament",
  "What the forest creatures do when the campers finally fall asleep",
  "A funny name for a very moody lighthouse keeper",
  "The most pretentious way to describe a spilled cup of coffee",
  "What the scarecrow is secretly thinking about the crows",
  "A ridiculous reason to build a giant moat around your suburban house",
  "The worst thing to hear from a museum tour guide",
  "A funny name for a pigeon that thinks it's a high-society fashion critic",
  "What a posh vampire says when they accidentally burn their tongue on hot tea",
  "The awkward moment when you realize you've been talking to a mannequin",
  "What the forest owls think of your campfire singing voice",
  "A funny name for a pet ferret that is trained in martial arts",
  "The absolute worst song to play while escaping a swarm of bees",
  "A ridiculous excuse for why you are covered in glitter at a funeral",
  "What the grandfather clock is thinking when it strikes 13 times",
  "A pretentious wine critic reviewing the vintage of a juice box",
  "The worst thing to say during a quiet moment at a high-stakes chess match",
  "A funny name for a ghost that only haunts your kitchen pantry",
  "What the squirrels in the park think about your jogging technique",
  "A terrible name for an elegant perfume that smells like old library books",
  "Something you shouldn't say when you get lost in a hedge maze",
  "A funny name for a turtle that is trying to break the land speed record",
  "The real reason the spooky scarecrow is wearing a tailored suit",
  "What the local bats are discussing when they fly in circles at dusk",
  "A ridiculous excuse for why you brought a telescope to a diner",
  "The most awkward thing to say to a mime who won't stop following you",
  "A highly sophisticated frog writing a review of a local pond",
  "What the ghost of a medieval knight thinks of your smart TV",
  "A terrible theme for a luxury wedding on a yacht",
  "A funny name for a squirrel that is always trying to sell you insurance",
  "The worst thing to find inside a hollow pumpkin on Halloween",
  "Something you shouldn't do during a quiet moment in a cathedral",
  "A ridiculous fashion trend that involves wearing giant inflatable boots",
  "What the garden gnome is secretly writing down in its notebook",
  "A pretentious food critic describing the mouthfeel of a soggy potato chip",
  "The awkward silence after you tell a joke that only you find hilarious",
  "What the spooky old house is thinking when new tenants move in",
  "A funny name for a cat that thinks it is a renowned detective",
  "A terrible excuse for why you have a bird nest in your hair",
  "The absolute worst song to play during a high-stakes space mission",
  "What the smart toaster is secretly planning with the smart fridge",
  "A highly dramatic loon singing an opera about a lost fish",
  "The most awkward thing to say during a silent elevator ride with your boss",
  "A funny name for a ghost that only haunts your laundry basket",
  "What the crows think of your attempts to be stylish",
  "A terrible slogan for an upscale organic soap brand",
  "Something you shouldn't do when trying to impress a dragon",
  "A ridiculous reason to wear a suit of armor to the supermarket",
  "What the gargoyles on the roof do when it starts pouring rain",
  "A funny name for an owl that is terrible at keeping secrets",
  "The worst thing to find inside a vintage velvet chest",
  "A posh lady trying to explain how to do a kickflip on a skateboard",
  "What the trees in the forest whisper when a lumberjack walks by",
  "The one text you should never have sent but absolutely did",
  "What your browser history would say if it testified against you in court",
  "The world's worst podcast name and its completely niche topic",
  "A fortune cookie message that is alarmingly specific to your life right now",
  "What your pet would tell a therapist about living with you",
  "The lie your GPS is definitely telling you",
  "The unspoken rule at every wedding that nobody ever mentions",
  "What the first five minutes of therapy sound like when you're not ready to talk",
  "The least inspiring motivational poster ever hung in an office",
  "The real reason you stayed in that job for three extra years",
  "A breakup text written entirely in food delivery app lingo",
  "The one thing you pretend not to know how to do so nobody asks you to do it",
  "What doomscrolling at 2 AM is actually doing to your personality",
  "The most passive-aggressive way to leave a note for a roommate",
  "A rejected Hallmark movie title that's a little too real",
  "What the friend group chat looks like after someone cancels plans last minute",
  "The internal monologue of someone who just accidentally liked a photo from 2017",
  "A job title that sounds important but is completely made up",
  "The worst Wikipedia rabbit hole to fall into at midnight",
  "What your coworker is actually thinking during the all-hands meeting",
  "The most chaotic energy a person can bring to a potluck",
  "A dating app bio that is technically accurate but deeply concerning",
  "The thing everyone pretends they didn't see at the office holiday party",
  "What your search history says about you as a person",
  "A reality TV show that would ruin every friendship it touched",
  "The most cursed thing to say during the silence after someone says 'I love you' first",
  "What someone's Spotify Wrapped says about their entire personality",
  "A headline from a newspaper in a timeline where everything went slightly wrong",
  "The worst icebreaker question ever used at a team-building retreat",
  "What happens when two passive-aggressive people try to have an argument",
  "The thing you have to explain to a tourist that makes your city sound unhinged",
  "A secret society that sounds sinister but is actually just about something mundane",
  "The most dramatic possible response to running out of coffee",
  "What airport security is actually thinking while they wave you through",
  "A self-help book title written by someone who clearly needs help",
  "The worst possible way to end a first date that was actually going well",
  "What your houseplants would write in their Yelp review of you",
  "The thing your GPS reroutes around that it will never explain",
  "A conspiracy theory about why printers always break at the worst moment",
  "What the group chat looks like when someone asks 'what does everyone want for dinner'",
  "The most awkward way to run into an ex at a grocery store",
  "A name for the specific emotion you feel when your phone dies at 3%",
  "The thing every adult secretly still doesn't understand how to do",
  "What the delivery driver is thinking when they take a photo of your package",
  "A phrase that sounds encouraging but is actually devastating",
  "The most chaotic energy you can bring to a game night",
  "What someone's LinkedIn profile reveals about their deepest insecurities",
  "The worst possible person to get stuck next to on a red-eye flight",
  "A travel destination that sounds glamorous until you look it up",
  "What happens inside every person's brain when a meeting could've been an email",
  "The thing someone does that instantly tells you they were never in band",
  "A text you send that has a very different meaning with and without a period",
  "The most chaotic possible advice column response",
  "What a ghost from 1987 is most confused about in the modern world",
  "The unwritten rule of every neighborhood that nobody will officially admit to",
  "A very specific reason to ghost someone that is somehow totally valid",
  "What the vending machine is judging you for at 11:30 PM",
  "The moment you realized you had become your parents",
  "A way to describe your personality that sounds like a red flag but isn't",
  "The most unnecessary thing that exists and yet somehow you own one",
  "What adult you would say to teenage you, besides 'put down the phone'",
  "The worst possible thing to admit on a first date that is also totally true",
  "A conspiracy theory about what happens inside a car wash",
  "The thing every generation thinks it invented that it absolutely did not",
  "A job that sounds fictional but somehow requires a real degree",
  "What your dog is actually doing while you're at work",
  "The most chaotic energy you can bring to a baby shower",
  "A rejected name for a social media platform that explains why it was rejected",
  "What the person behind you in line is silently judging you for",
  "The phrase that sounds like an insult but is technically a compliment",
  "A completely unhinged reason to be late that is somehow true",
  "What the checkout self-scanner is thinking when it says 'unexpected item'",
  "The thing you lie about on a regular basis that doesn't even matter",
  "A children's book title that is way too real for adults",
  "What someone's home screen arrangement says about their mental state",
  "The most chaotic energy you can bring to a work presentation",
  "A plot twist ending to the last argument you had",
  "What the skeleton in a haunted house is actually tired of doing",
  "The most ominous possible out-of-office email auto-reply",
  "A very specific thing that makes you feel like a real adult",
  "What happens in your brain the moment you realize you left the stove on",
  "The worst possible thing to say immediately after you win an argument",
  "A name for the feeling you get when someone starts a sentence with 'no offense but'",
  "What a toddler and a CEO have in common",
  "The most unhinged possible reason to end a friendship that somehow feels fair",
  "A job interview question that would actually reveal a person's true character",
  "What your skeleton is doing while you're pretending everything's fine",
  "The thing every person Googles at 1 AM that they refuse to admit to",
  "A bumper sticker that perfectly describes your energy this week",
  "What happens when two people who are both 'bad at texting' date each other",
  "The most depressing phrase to hear from a smart speaker at full volume",
  "A very specific sign that someone was raised without Wi-Fi",
  "What your inner monologue sounds like in the checkout line at IKEA",
  "The most passive-aggressive thing you can put on a gift card",
  "A name for the specific pain of watching someone else explain your own joke",
  "What happens to a person the moment they discover they've been mispronouncing a word for years",
  "The most dramatic thing that can happen at a silent retreat",
  "A completely honest tagline for a popular social media app",
  "What a raccoon would put on its LinkedIn profile",
  "The internal debate you have every time you RSVP 'maybe'",
  "A reality check that arrives exactly ten years too late",
  "What the little voice in your head says right before you make a questionable decision",
  "The most unsettling compliment a stranger can give you",
  "A sign that a vacation has gone slightly off the rails",
  "What three-day-old leftovers would say if they could speak",
  "The worst possible time to receive an inspirational quote notification",
  "A term for the specific exhaustion of being perceived by other people",
  "What your alarm clock is actually trying to tell you",
  "The most chaotic possible last will and testament",
  "A thing that sounds like wisdom but is actually just a cry for help",
  "What it means when someone describes themselves as 'brutally honest'",
  "The most ominous fortune you could pull from a fortune cookie",
  "A job description that is technically accurate but sounds unhinged",
  "What happens inside every introvert's brain thirty minutes into a party",
  "The most unhinged advice your dad has ever given that turned out to be correct",
  "A phrase that means different things before and after you have kids",
  "What the ghost haunting your apartment is actually upset about",
  "The most passive-aggressive thing you can do at a potluck",
  "A sign that someone has been watching too much true crime",
  "What a motivational speaker would say if they were being completely honest"
];

let text = "";
let textKey = "";

function chips(names, doneNames) {
  return el("div", { className: "cah-status" }, names.map((n) => el("span", { className: "cah-pill" + (doneNames.includes(n) ? " in" : "") }, [(doneNames.includes(n) ? "✓ " : "") + n])));
}
function board(v) {
  return el("div", { className: "cah-scores", "aria-label": "Scores" }, [...v.players].sort((a, b) => b.score - a.score).map((p) => el("div", { className: "cah-chip" }, [
    el("span", { className: "cc-name", text: p.name }), el("span", { className: "cc-pts", text: String(p.score) }),
  ])));
}
const promptCard = (t) => el("div", { className: "play-card prompt qp-prompt" }, [el("span", { text: t })]);
const roundLabel = (v) => (v.round === 3 ? "The Last Lash" : `Round ${v.round}`);

function render(ui) {
  const v = ui.view;
  switch (v.phase) {
    case "write": return renderWrite(ui, v);
    case "vote": return renderVote(ui, v);
    case "reveal": return renderDuelReveal(ui, v);
    case "board": return renderBoard(ui, v);
    case "last_vote": return renderLastVote(ui, v);
    case "last_reveal": return renderLastReveal(ui, v);
    default: return renderDone(ui, v);
  }
}

function renderWrite(ui, v) {
  const tasks = v.myTasks || [];
  const next = tasks.find((t) => !t.answered);
  const nodes = [turnBanner(next ? `${ui.local ? ui.me + ": " : ""}${roundLabel(v)}` : "Answers in", !!next && !ui.local)];
  if (next) {
    const n = tasks.findIndex((t) => t.id === next.id) + 1;
    nodes.push(promptCard(next.prompt));
    if (textKey !== `${v.round}:${next.id}`) { textKey = `${v.round}:${next.id}`; text = ""; }
    const send = () => { const t = text.trim(); if (t) { text = ""; ui.act({ type: "answer", task: next.id, text: t }); } };
    const button = el("button", { className: "btn", type: "button", disabled: !text.trim(), text: tasks.length > 1 && n < tasks.length ? "Send, next prompt" : "Send", onClick: send });
    const input = el("input", {
      type: "text", maxlength: "90", value: text, placeholder: "Your funniest answer", "data-keep": "qp-text", enterkeyhint: "send", "aria-label": "Your answer", autocomplete: "off",
      onInput: (e) => { text = e.target.value; button.disabled = !text.trim(); },
      onKeydown: (e) => { if (e.key === "Enter") send(); },
    });
    nodes.push(el("div", { className: "panel center" }, [
      tasks.length > 1 ? el("div", { className: "gk-label", style: "text-align:center; margin-top:0;", text: `Prompt ${n} of ${tasks.length}` }) : null,
      input, el("div", { style: "height:12px" }), button,
    ]));
  } else if (!ui.watching) {
    nodes.push(el("div", { className: "panel center" }, [el("p", { className: "muted anim-pulse", style: "margin:6px 0;", text: "Waiting for everyone else…" })]));
  }
  if (!ui.local) nodes.push(chips(v.players.map((p) => p.name), v.written || []));
  return nodes;
}

function answerCard(text, opts = {}) {
  return el("button", {
    type: "button", className: "play-card response qp-answer" + (opts.picked ? " selected" : ""), disabled: !opts.onTap, onClick: opts.onTap,
    style: opts.style || "",
  }, [el("span", { text })]);
}

function renderVote(ui, v) {
  const m = v.matchup;
  const nodes = [turnBanner(m.mine ? "Your answer is up" : m.canVote ? (ui.local ? `${ui.me} votes` : "Vote!") : "Voted", m.canVote && !ui.local)];
  nodes.push(promptCard(m.prompt));
  const fresh = isNew("qp.duel", `${v.round}:${v.cur}`);
  nodes.push(el("div", { className: "qp-duel" + (fresh ? " reveal" : "") }, [
    answerCard(m.a1, { picked: m.myVote === 1, onTap: m.canVote ? () => ui.act({ type: "vote", choice: 1 }) : null, style: "--i:0" }),
    el("div", { className: "qp-vs", text: "vs" }),
    answerCard(m.a2, { picked: m.myVote === 2, onTap: m.canVote ? () => ui.act({ type: "vote", choice: 2 }) : null, style: "--i:1" }),
  ]));
  if (!ui.local) nodes.push(chips(m.voters, m.voted));
  nodes.push(el("p", { className: "muted center", style: "font-size:0.8rem;", text: `Matchup ${v.cur + 1} of ${v.totalMatchups}` }));
  return nodes;
}

function renderDuelReveal(ui, v) {
  const r = v.reveal;
  const nodes = [turnBanner("The votes are in", false), promptCard(r.prompt)];
  const fresh = isNew("qp.reveal", `${v.round}:${v.cur}`);
  nodes.push(el("div", { className: "qp-duel results" + (fresh ? " reveal" : "") }, r.answers.map((a, i) => el("div", { className: "qp-result" + (a.votes > 0 && a.votes >= Math.max(...r.answers.map((x) => x.votes)) ? " winner" : ""), style: `--i:${i}` }, [
    el("div", { className: "qp-result-text", text: a.text }),
    el("div", { className: "qp-result-meta" }, [el("strong", { text: a.player }), el("span", { text: `${a.votes} vote${a.votes === 1 ? "" : "s"}` }), el("span", { className: "qp-pts", text: `+${a.pts}` })]),
    a.quiplash ? el("div", { className: "qp-badge", text: "QUIPLASH!" }) : null,
  ]))));
  nodes.push(board(v));
  nodes.push(el("button", { className: "btn", type: "button", style: "margin-top:14px;", text: v.cur + 1 < v.totalMatchups ? "Next matchup" : "See the scores", onClick: () => ui.act({ type: "next" }) }));
  return nodes;
}

function renderBoard(ui, v) {
  const rows = [...v.players].sort((a, b) => b.score - a.score);
  return [
    el("div", { className: "panel center" }, [el("h2", { text: `After round ${v.round}` }), podium(rows.map((p) => ({ name: p.name, score: p.score })), "")]),
    el("button", { className: "btn", type: "button", text: v.round === 1 ? "Start round 2 (double points)" : "Start the Last Lash", onClick: () => ui.act({ type: "next" }) }),
  ];
}

function renderLastVote(ui, v) {
  const l = v.lastVote;
  const nodes = [turnBanner(l.canVote ? (ui.local ? `${ui.me} votes` : "Vote for your favourite") : "Voted", l.canVote && !ui.local), promptCard(l.prompt)];
  nodes.push(el("div", { className: "qp-list" }, l.answers.map((a) => answerCard(a.text, {
    picked: l.myVote === a.i,
    onTap: l.canVote && !a.mine ? () => ui.act({ type: "last_vote", index: a.i }) : null,
  }))));
  if (!ui.local) nodes.push(chips(v.players.map((p) => p.name), l.voted));
  return nodes;
}

function renderLastReveal(ui, v) {
  const r = v.reveal;
  const fresh = isNew("qp.last", `${v.seq}`);
  return [
    turnBanner("The Last Lash", false), promptCard(r.prompt),
    el("div", { className: "qp-list results" + (fresh ? " reveal" : "") }, r.answers.map((a, i) => el("div", { className: "qp-result" + (i === 0 ? " winner" : ""), style: `--i:${i}` }, [
      el("div", { className: "qp-result-text", text: a.text }),
      el("div", { className: "qp-result-meta" }, [el("strong", { text: a.player }), el("span", { text: `${a.votes} vote${a.votes === 1 ? "" : "s"}` }), el("span", { className: "qp-pts", text: `+${a.pts}` })]),
    ]))),
    el("button", { className: "btn", type: "button", style: "margin-top:14px;", text: "See the winner", onClick: () => ui.act({ type: "next" }) }),
  ];
}

function renderDone(ui, v) {
  const rows = [...v.players].sort((a, b) => b.score - a.score);
  return [
    el("div", { className: "panel center" }, [el("h2", { text: `${rows[0].name} wins!` }), podium(rows.map((p) => ({ name: p.name, score: p.score })), "")]),
    ui.footer(),
  ];
}

export const start = makeGame({
  id: "quiplash",
  engine: Q,
  title: "Quiplash",
  icon: () => icons.meeting(),
  localNames: ["", "", ""],
  localMin: 3,
  options: [],
  rules: [
    "Every prompt goes to two players, who each write a funny answer in secret. In rounds 1 and 2 you answer two prompts.",
    "Then everyone else votes for the answer they like better. You can't vote on your own matchup.",
    "Each vote is worth 100 points in round 1 and 200 in round 2. If one answer gets every vote it's a QUIPLASH and earns a 150 point bonus.",
    "Round 3 is the Last Lash: one prompt for everybody, everyone votes for their favourite (not their own), and every vote is worth 300.",
    "Pass and play: the phone asks you to hand it over before each person writes or votes so answers stay secret.",
  ],
  payload: () => ({ prompts: shuffle(PROMPTS.slice()) }),
  handoff: (v, state) => {
    if (v.phase === "write" || v.phase === "vote" || v.phase === "last_vote") { const who = Q.actor(state); return who ? { who, key: `${v.round}:${v.phase}:${v.cur}:${who}` } : null; }
    return null;
  },
  render,
});
