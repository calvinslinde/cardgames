// Story templates for Cozy Chronicles, one set for each table size (3 to 8 players): blanks to fill and the sentences they go in.

export const STORIES = {
  3: [
    {
      title: "The Glowing Marshmallow 🏕️",
      blanks: [
        { key: "p1_animal", label: "Noun (Forest Animal)" },
        { key: "p1_adjective", label: "Adjective (Silly)" },
        { key: "p1_color", label: "Adjective (Glowing Color)" },
        { key: "p1_food", label: "Noun (Campfire Snack)" },
        { key: "p1_place", label: "Noun (Secret Hideout)" },
        { key: "p2_insect", label: "Noun (Plural Bug)" },
        { key: "p2_hat", label: "Noun (Funny Hat)" },
        { key: "p2_weapon", label: "Noun (Silly Object)" },
        { key: "p2_number", label: "Noun (Large Number)" },
        { key: "p2_sound", label: "Noun (Weird Sound)" },
        { key: "p3_verb", label: "Verb (Weird Action)" },
        { key: "p3_feeling", label: "Adjective (Emotion)" },
        { key: "p3_clothing", label: "Noun (Cozy Clothing)" },
        { key: "p3_drink", label: "Noun (Warm Beverage)" },
        { key: "p3_gesture", label: "Noun (Victory Gesture)" }
      ],
      sentences: [
        "A hungry {p1_adjective} {p1_animal} finds a legendary, {p1_color} {p1_food} hidden inside a secret {p1_place}.",
        "Suddenly, a swarm of angry {p2_insect} wearing tiny {p2_hat} guards the prize, wielding {p2_weapon} while shouting {p2_sound} {p2_number} times!",
        "To distract them, the camper decides to {p3_verb} in their {p3_clothing}, making everyone feel {p3_feeling} while sipping {p3_drink} and doing a {p3_gesture}."
      ]
    },
    {
      title: "The Dock Cannonball 💦",
      blanks: [
        { key: "p1_clothing", label: "Noun (Silly Swimwear)" },
        { key: "p1_animal", label: "Noun (Cute Critter)" },
        { key: "p1_adjective", label: "Adjective (Slippery)" },
        { key: "p1_dock", label: "Noun (Lake Object)" },
        { key: "p1_weather", label: "Adjective (Weather)" },
        { key: "p2_verb", label: "Verb (Action)" },
        { key: "p2_number", label: "Number" },
        { key: "p2_sound", label: "Noun (Loud Noise)" },
        { key: "p2_water", label: "Noun (Type of Liquid)" },
        { key: "p2_feeling", label: "Adjective (Shocked)" },
        { key: "p3_creature", label: "Noun (Giant Lake Monster)" },
        { key: "p3_mouth", label: "Noun (Body Part)" },
        { key: "p3_food", label: "Noun (Silly Snack)" },
        { key: "p3_color", label: "Adjective (Neon Color)" },
        { key: "p3_verb2", label: "Verb (Action)" }
      ],
      sentences: [
        "A brave {p1_animal} wearing professional {p1_clothing} stands on the {p1_adjective} {p1_dock} during a {p1_weather} night.",
        "He decides to {p2_verb} into the sky, performing {p2_number} backflips before hitting the {p2_water} with a loud {p2_sound}, making everyone feel {p2_feeling}!",
        "He splashes directly into the wide open {p3_mouth} of a giant {p3_color} {p3_creature} who was casually chewing {p3_food} and trying to {p3_verb2}."
      ]
    }
  ],
  4: [
    {
      title: "The Lost Explorer 🗺️",
      blanks: [
        { key: "p1_job", label: "Noun (Silly Profession)" },
        { key: "p1_hat", label: "Noun (Type of Hat)" },
        { key: "p1_color", label: "Adjective (Bright Color)" },
        { key: "p1_object", label: "Noun (Navigation Tool)" },
        { key: "p2_animal", label: "Noun (Sneaky Forest Critter)" },
        { key: "p2_glasses", label: "Noun (Type of Eyewear)" },
        { key: "p2_stolen", label: "Noun (Valuable Object)" },
        { key: "p2_dropped", label: "Noun (Silly Item)" },
        { key: "p3_verb", label: "Verb (Athletic Move)" },
        { key: "p3_chase", label: "Noun (Chasing Method)" },
        { key: "p3_sound", label: "Noun (Animal Noise)" },
        { key: "p3_place", label: "Noun (High Spot)" },
        { key: "p4_adjective", label: "Adjective (Funny)" },
        { key: "p4_pose", label: "Noun (Funny Face/Pose)" },
        { key: "p4_social", label: "Noun (Social Media Platform)" },
        { key: "p4_reward", label: "Noun (Shiny Prize)" }
      ],
      sentences: [
        "A lost {p1_job} wearing a {p1_color} {p1_hat} attempts to read a map using a {p1_object}.",
        "Suddenly, a sneaky {p2_animal} wearing {p2_glasses} steals the map, leaving a {p2_dropped} on the ground.",
        "The explorer has to {p3_verb} through the woods, executing a {p3_chase} while making a {p3_sound} to corner the thief on a {p3_place}.",
        "They end up taking a {p4_adjective} selfie making {p4_pose} faces for {p4_social}, rewarding themselves with a {p4_reward}."
      ]
    },
    {
      title: "The Canoe Captain 🛶",
      blanks: [
        { key: "p1_hat", label: "Noun (Fancy Hat)" },
        { key: "p1_animal", label: "Noun (Small Bird)" },
        { key: "p1_color", label: "Adjective (Shiny Color)" },
        { key: "p1_vehicle", label: "Noun (Type of Boat)" },
        { key: "p2_wave", label: "Adjective (Oceanic)" },
        { key: "p2_sound", label: "Noun (Loud Sound)" },
        { key: "p2_place", label: "Noun (High Location)" },
        { key: "p2_feeling", label: "Adjective (Scared)" },
        { key: "p3_creature", label: "Noun (Lake Monster Name)" },
        { key: "p3_color", label: "Adjective (Neon Color)" },
        { key: "p3_action", label: "Verb (Action)" },
        { key: "p3_body", label: "Noun (Body Part)" },
        { key: "p4_food", label: "Noun (Silly Snack)" },
        { key: "p4_adjective", label: "Adjective (Warm)" },
        { key: "p4_time", label: "Noun (Time of Day)" },
        { key: "p4_verb", label: "Verb (Action)" }
      ],
      sentences: [
        "A tiny {p1_animal} wearing a fancy {p1_hat} takes steering control of a {p1_color} {p1_vehicle}.",
        "Suddenly, a {p2_wave} wave hits with a loud {p2_sound}, sending the captain high into the {p2_place} while feeling {p2_feeling}.",
        "A friendly {p3_color} lake monster named {p3_creature} decides to {p3_action} and catches the falling bird perfectly on its {p3_body}.",
        "They sail off into the {p4_adjective} {p4_time} together, sharing a bucket of {p4_food} and trying to {p4_verb}."
      ]
    }
  ],
  5: [
    {
      title: "The Energetic Bear 🐻",
      blanks: [
        { key: "p1_animal", label: "Noun (Forest Animal)" },
        { key: "p1_adjective", label: "Adjective (Sleepy)" },
        { key: "p1_drink", label: "Noun (Silly Liquid)" },
        { key: "p2_dance", label: "Verb (Dance Move)" },
        { key: "p2_sound", label: "Noun (Exclamation)" },
        { key: "p2_place", label: "Noun (Cozy Spot)" },
        { key: "p3_container", label: "Noun (Large Container)" },
        { key: "p3_filled", label: "Noun (Slippery Stuff)" },
        { key: "p3_adjective2", label: "Adjective (Messy)" },
        { key: "p4_critter", label: "Noun (Plural Forest Bugs)" },
        { key: "p4_feeling", label: "Adjective (Emotional State)" },
        { key: "p4_look", label: "Noun (Facial Expression)" },
        { key: "p5_prize", label: "Noun (Silly Trophy)" },
        { key: "p5_material", label: "Noun (Natural Material)" },
        { key: "p5_verb", label: "Verb (Action)" }
      ],
      sentences: [
        "A {p1_adjective} {p1_animal} decides to brew a giant, steaming mug of {p1_drink}.",
        "He drinks it and gets so energized that he starts to {p2_dance} through the woods, shouting {p2_sound} toward the {p2_place}.",
        "He loses control and crashes face-first into a giant {p3_container} filled with {p3_filled}, making a {p3_adjective2} splash.",
        "All the nearby {p4_critter} gather around, looking extremely {p4_feeling} and wearing a {p4_look}.",
        "They award him a {p5_prize} made of {p5_material} to {p5_verb} his epic performance!"
      ]
    },
    {
      title: "The Spa Day 🧖‍♂️",
      blanks: [
        { key: "p1_animal", label: "Noun (Large Critter)" },
        { key: "p1_adjective", label: "Adjective (Stressed)" },
        { key: "p1_spring", label: "Noun (Wet Location)" },
        { key: "p2_assistant", label: "Noun (Plural Small Animal)" },
        { key: "p2_food", label: "Noun (Type of Food)" },
        { key: "p2_action", label: "Verb (Relieving Action)" },
        { key: "p3_fish", label: "Noun (Lake Creature)" },
        { key: "p3_adjective2", label: "Adjective (Vibrant)" },
        { key: "p3_sound", label: "Noun (Splash Sound)" },
        { key: "p4_item", label: "Noun (Slippery Toiletries)" },
        { key: "p4_direction", label: "Noun (Slope/Angle)" },
        { key: "p4_reaction", label: "Noun (Scream/Sound)" },
        { key: "p5_bed", label: "Noun (Cozy Spot)" },
        { key: "p5_sound2", label: "Noun (Sleeping Sound)" },
        { key: "p5_adjective3", label: "Adjective (Warm)" }
      ],
      sentences: [
        "A highly {p1_adjective} {p1_animal} decides to take a relaxing spa day inside a hot mud {p1_spring}.",
        "Two friendly {p2_assistant} place fresh slices of {p2_food} over his eyes and attempt to {p2_action} his back.",
        "Suddenly, a giant {p3_adjective2} {p3_fish} jumps out of the water with a loud {p3_sound} to join the spa session.",
        "The bear gets startled, slips on a bar of {p4_item}, and rolls down the muddy {p4_direction} while shouting {p4_reaction}!",
        "He lands perfectly inside a {p5_adjective3} {p5_bed}, completely warm and making {p5_sound2} noises as he falls asleep."
      ]
    }
  ],
  6: [
    {
      title: "The Frog Cowboy 🤠",
      blanks: [
        { key: "p1_hat", label: "Noun (Funny Hat)" },
        { key: "p1_animal", label: "Noun (Ridable Creature)" },
        { key: "p1_adjective", label: "Adjective (Tiny)" },
        { key: "p2_drink", label: "Noun (Silly Liquid)" },
        { key: "p2_bartender", label: "Noun (Forest Animal)" },
        { key: "p2_place", label: "Noun (Cozy Establishment)" },
        { key: "p3_gang", label: "Noun (Plural Animal Gang)" },
        { key: "p3_feeling", label: "Adjective (Angry)" },
        { key: "p3_door", label: "Noun (Weird Material)" },
        { key: "p4_weapon", label: "Noun (Silly Throwing Food)" },
        { key: "p4_adjective2", label: "Adjective (Messy)" },
        { key: "p4_sound", label: "Noun (Loud Sound)" },
        { key: "p5_vehicle", label: "Noun (Flying Object)" },
        { key: "p5_color", label: "Adjective (Neon Color)" },
        { key: "p5_escape", label: "Verb (Action)" },
        { key: "p6_camper", label: "Noun (Profession/Job)" },
        { key: "p6_container", label: "Noun (Cozy Mug)" },
        { key: "p6_verb", label: "Verb (Cozy Action)" }
      ],
      sentences: [
        "A {p1_adjective} frog wearing a ten-gallon {p1_hat} rides a majestic {p1_animal} like a horse.",
        "They arrive at the {p2_place} and order two shots of cold {p2_drink} from a {p2_bartender} bartender.",
        "Suddenly, a {p3_feeling} rival gang of {p3_gang} bursts through the swinging {p3_door} doors.",
        "The room erupts with a {p4_sound}, turning into a {p4_adjective2} food fight using {p4_weapon}.",
        "The frog decides to {p5_escape} the chaos by flying out the window on a {p5_color} {p5_vehicle}.",
        "He lands safely inside a warm {p6_container} of cocoa held by a cozy {p6_camper} who loves to {p6_verb}."
      ]
    }
  ],
  7: [
    {
      title: "The Close Encounter 👽",
      blanks: [
        { key: "p1_color", label: "Adjective (Neon Color)" },
        { key: "p1_ship", label: "Noun (Type of Vehicle)" },
        { key: "p1_sound", label: "Noun (Weird Noise)" },
        { key: "p2_clothing", label: "Noun (Cozy Clothing)" },
        { key: "p2_instrument", label: "Noun (Musical Instrument)" },
        { key: "p2_alien", label: "Noun (Weird Alien Creature)" },
        { key: "p3_dance", label: "Noun (Type of Dance)" },
        { key: "p3_adjective", label: "Adjective (Hypnotic)" },
        { key: "p3_verb", label: "Verb (Action)" },
        { key: "p4_effect", label: "Noun (Superpower/Effect)" },
        { key: "p4_feeling", label: "Adjective (Happy)" },
        { key: "p4_campers", label: "Noun (Plural Job)" },
        { key: "p5_job", label: "Noun (Profession/Job)" },
        { key: "p5_dropped", label: "Noun (Useful Object)" },
        { key: "p5_reaction", label: "Noun (Shocked Reaction)" },
        { key: "p6_animal", label: "Noun (Small Animal)" },
        { key: "p6_laser", label: "Noun (Silly Weapon)" },
        { key: "p6_sound2", label: "Noun (Zap Sound)" },
        { key: "p7_food", label: "Noun (Campfire Food)" },
        { key: "p7_rhythm", label: "Noun (Instrument/Object)" },
        { key: "p7_verb2", label: "Verb (Action)" }
      ],
      sentences: [
        "A glowing {p1_color} {p1_ship} lands quietly in a dark forest clearing with a soft {p1_sound}.",
        "A strange {p2_alien} steps out of the ship wearing a {p2_clothing} and holding a {p2_instrument}.",
        "He joins the group and performs a {p3_adjective} {p3_dance} song, trying to {p3_verb} under the stars.",
        "The alien teaches the {p4_feeling} {p4_campers} how to float and experience zero-gravity {p4_effect}.",
        "A local {p5_job} walks up, experiences pure {p5_reaction}, and drops his {p5_dropped} in absolute shock.",
        "The startled alien accidentally fires his {p6_laser}, and with a loud {p6_sound2} turns the ranger into a {p6_animal}.",
        "They all eat {p7_food} together while the ranger beats out the rhythm on a {p7_rhythm} and tries to {p7_verb2}."
      ]
    }
  ],
  8: [
    {
      title: "The Bigfoot Selfie 🤳",
      blanks: [
        { key: "p1_job", label: "Noun (Outdoor Hobbyist)" },
        { key: "p1_item", label: "Noun (Optical Gear)" },
        { key: "p1_place", label: "Noun (Forest Location)" },
        { key: "p2_drink", label: "Noun (Cold Beverage)" },
        { key: "p2_glasses", label: "Noun (Cool Eyewear)" },
        { key: "p2_beast", label: "Noun (Legendary Monster)" },
        { key: "p3_dropped", label: "Noun (Expensive Gadget)" },
        { key: "p3_feeling", label: "Adjective (Terrified)" },
        { key: "p3_sound", label: "Noun (Gasp Sound)" },
        { key: "p4_pose", label: "Noun (Funny Face/Pose)" },
        { key: "p4_pose_adj", label: "Adjective (Goofy)" },
        { key: "p4_camera", label: "Noun (Camera Type)" },
        { key: "p5_thief", label: "Noun (Sneaky Animal)" },
        { key: "p5_clothing", label: "Noun (Silly Outfit)" },
        { key: "p5_tree", label: "Noun (Type of Tree)" },
        { key: "p6_shower", label: "Noun (Plural Falling Items)" },
        { key: "p6_shaking", label: "Verb (Vigorous Action)" },
        { key: "p6_adjective2", label: "Adjective (Sticky)" },
        { key: "p7_device", label: "Noun (Smart Gadget)" },
        { key: "p7_condition", label: "Adjective (Dirty)" },
        { key: "p7_action", label: "Verb (Action)" },
        { key: "p8_gesture", label: "Noun (Victory Gesture)" },
        { key: "p8_celebration", label: "Noun (Festive Activity)" },
        { key: "p8_feeling2", label: "Adjective (Completely Satisfied)" }
      ],
      sentences: [
        "An excited {p1_job} looks through his {p1_item} near a spooky {p1_place}.",
        "Right behind him, a cool {p2_beast} is casually wearing {p2_glasses} and drinking {p2_drink}.",
        "The hiker turns around, makes a loud {p3_sound}, and drops his {p3_dropped} in a {p3_feeling} panic.",
        "The beast picks it up, sets up a {p4_camera}, and suggests they pose making {p4_pose_adj} {p4_pose} faces.",
        "A mischievous {p5_thief} wearing a {p5_clothing} steals the device and climbs a tall {p5_tree}.",
        "They shake the tree trunk, executing a {p6_shaking} move until a shower of {p6_adjective2} {p6_shower} falls down.",
        "They retrieve the {p7_condition} {p7_device} safely, and decide to {p7_action} it to clean it.",
        "They share a glorious {p8_gesture} and start a {p8_celebration}, feeling {p8_feeling2} under the starry sky."
      ]
    }
  ]
};
