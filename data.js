// Foothills Futsal at-home skills: the moves, the 4-week plan and the coach playlists.
// Text comes from the "Foothills Skill Library – Move Details" sheet; videos and coach voice live on the club site's CDN.

const VIDEO_BASE = 'https://vid.cdn-website.com/1b63753e/videos/';
const POSTER_BASE = 'https://irp.cdn-website.com/1b63753e/dms3rep/multi/opt/sah3-';
const VOICE_BASE = 'https://irp.cdn-website.com/1b63753e/audio/ffsteps-';
export const LOGO = 'https://irp.cdn-website.com/1b63753e/dms3rep/multi/ffc-badge.svg';   // the round club badge used on apparel

// clip name -> video file on the CDN
const VID = {
  '1st-person-combo-pull-back-v-pull': 'aef6a1fb-bb61-4e5c-8a07-0cc3de6c1750_sahhq',
  '1st-person-pull-back': '5fb1dbd1-043c-4277-ab23-83ccfa0ec197_sahhq',
  '1st-person-pull-back-behind-the-leg': 'cd0702d9-583d-4edc-9ddb-804e515cc92a_sahhq',
  '1st-person-sole-rolls-hard': 'ce83b6c3-f0a2-4a14-afb1-14e6e8c68fa5_sahhq',
  '1st-person-v-pull': '45bccc76-8186-482a-9daf-a9b52b43d078_sahhq',
  'combo-pull-back-behind-leg-pull-back': 'c5fa380c-b25d-488a-8fd2-51c61f7cb2a6_sahhq',
  'combo-pull-back-rivelino': '15ab4be1-0192-42b8-b64e-c2506985547d_sahhq',
  'combo-pull-back-v-pull-behind-leg-pull-back': '41965d21-aea0-4777-814d-008513997e67_sahhq',
  'combo-pull-back-v-pull-easy': '2a50ec9c-7b3f-46c3-9f54-f3ac0aa5ad6b_sahhq',
  'combo-pull-back-v-pull-hard': '436feacc-73c1-4549-a97d-49a2e48c3401_sahhq',
  'combo-pull-back-v-pull-medium': '7d2426e7-2e76-4972-80cb-08aea92b031e_sahhq',
  'combo-v-drag-pull-back': '93f7b810-61bd-4451-8ae9-08d05fdc7130_sahhq',
  'croqueta-easy': '5854d11d-31a2-4a5c-a2a0-f1d251ff9988_sahhq',
  'croqueta-hard': 'e063fcfc-0812-44d2-abe9-e254892e8682_sahhq',
  'croqueta-medium': 'a387cbf5-f1d7-4f97-bdad-83816bafa3a1_sahhq',
  'pull-back-behind-leg-easy': ['56d0948a-1b00-490f-8fe0-aba50a06bbc2_sahhq', 'pull-back-behind-leg-easy-v'],
  'pull-back-behind-leg-hard': 'd88b9af5-9542-443e-86da-2ea32e279bc1_sahhq2',
  'pull-back-behind-leg-medium': 'fb1241dd-84de-4362-b5b6-881fce6967e0_sahhq',
  'pull-back-easy': '7cfdcb69-6694-4ddc-a968-5b33079654a9_sahhq4',
  'pull-back-hard': 'd9f6c4ac-1329-4769-8405-f46f07c5a440_sahhq',
  'pull-back-medium': 'c16b3ca6-9cb8-4c69-a375-705d8b86b88f_sahhq3',
  'sole-circles': 'd93f8898-3cb8-4c9e-b668-ea98b5f4cc2e_sahhq2',
  'sole-hop-turn-medium': '56306e05-710e-4291-8800-498a37014c94_sahhq3',
  'sole-pull-push-easy': '4cabe8dc-f7f5-4ef1-afa7-7d1357d4cd0a_sahhq2',
  'sole-pull-push-hard': '82737ee2-3ba6-4355-9cb4-0493c820272d_sahhq2',
  'sole-pull-push-medium': '893ae402-1617-4423-b87b-1a74d232a708_sahhq2',
  'sole-pulls-backwards-hard-1': 'e2d1e16f-1d14-4d7e-827f-f0010bd3403b_sahhq2',
  'sole-pulls-backwards-hard-2': '178c9162-572e-49c6-9dc5-be133a4d11c9_sahhq3',
  'sole-pulls-backwards-medium': 'e3ebaae6-c259-40a7-8970-13c4cb131e93_sahhq2',
  'sole-roll-across-easy': '505b2de0-d978-4398-9217-c31c15f068c1_sahhq3',
  'sole-roll-across-hard': '0bed7aa1-8d45-46b8-be9e-f39978cddeb8_sahhq',
  'sole-roll-across-medium': '02f81608-d275-492b-ad58-5de8bfb0aae2_sahhq3',
  'sole-roll-sideways-easy': '68c8712b-0603-4dff-963c-ebe37f860d90_sahhq3',
  'sole-roll-sideways-hard': 'dd73e3a1-daaa-41ff-ad1d-cba73a47cf56_sahhq3',
  'sole-roll-sideways-medium': '12539c23-8d91-4418-b92c-ac17ef49ba05_sahhq3',
  'sole-stop-go-hesi': '9eefda0e-0de4-465d-b914-ab9359157626_sahhq3',
  'triangles-easy': '5d661ee1-46e0-4d91-b3dc-6592df4c9fa7_sahhq3',
  'triangles-hard': '8faac430-4846-41ef-871f-9fe66f32b747_sahhq3',
  'triangles-medium': 'ed977144-fd47-4bab-aa6a-da63178333c1_sahhq3',
  'v-pull-back-easy': '2e003e01-2b2b-4601-ba03-ad7cb6820749_sahhq3',
  'v-pull-back-hard': '3c81f4c6-2bcc-4633-b3c3-227ea7a9622c_sahhq',
  'v-pull-back-medium': '19aff3c7-6dbd-4ebb-86e3-c27f68cf732c_sahhq',
  'warm-up-foundations-roll': 'e9c37c41-26fc-4740-8f1c-bb33322b90ed_sahhq3',
  'warm-up-sole-pull-back-croqueta': '3b786363-88a5-4a70-8539-bf1959547444_sahhq4',
  'warm-up-sole-pull-back-easy': '21cbdea0-5d59-4670-93ec-5c17b37140c1_sahhq3',
  'warm-up-sole-pull-back-hard': '87f757d3-9873-4919-a828-854ab046881f_sahhq3',
  'warm-up-sole-pull-back-medium': '23cb357e-9104-45fe-b66a-5e28401a4d80_sahhq3',
  'warm-up-toe-taps-foundations': '83b8c679-f6b1-47a0-aead-0cf7a62fe263_sahhq3',
  'warm-up-toe-taps-moving': '833c12af-5daa-4efc-8bf6-b6de08b74c14_sahhq3',
  'warm-up-walking-triangles': '2648ce9a-859b-437e-aad1-6997ad7a3b7b_sahhq3',
};

export function videoUrl(clip) {
  const v = VID[clip];
  if (!v) return '';
  const [file, name] = Array.isArray(v) ? v : [v, clip];
  return VIDEO_BASE + file + '-' + name + '-v.mp4';
}
export const posterUrl = (clip, w = 480) => POSTER_BASE + clip + '-' + w + 'w.jpg';
export const voiceUrl = slug => VOICE_BASE + slug + '.mp3';

export const SECTIONS = [
  { id: 'warm', name: 'Warm-up' },
  { id: 'skill', name: 'Skills' },
  { id: 'combo', name: 'Combinations' },
];

// One move, with one or more versions (levels). Each version: label, video clip, coach voice, and text.
// t: shared text for every version; a version can override any part of it.
const M = (id, sec, name, t, versions, extra = {}) => ({
  id, sec, name, ...extra,
  v: versions.map(([l, c, voice, over = {}]) => ({ l, c, voice: voice || id, ...t, ...over })),
});
const EMH = (base, voice, over = {}) => ['Easy', 'Medium', 'Hard'].map(l => [l, base + '-' + l.toLowerCase(), voice ? voice(l) : '', over[l] || {}]);

export const MOVES = [
  M('toe-taps', 'warm', 'Toe Taps', {}, [
    ['Foundations', 'warm-up-toe-taps-foundations', 'toe-taps-foundations', {
      d: 'Do 2 toe-taps into 2 foundations. Then repeat.',
      s: ['Touch the ball with the sole of your right foot.',
        'Move your right foot off the ball, then hop and touch the ball with the sole of your left foot.',
        'Repeat 2 times, then move into a foundation. Touch the ball with the inside of your right foot toward your left foot.',
        'Touch the ball with the inside of your left foot back to your right foot.',
        'Repeat 2 times.'],
      tip: 'Try to hop from one foot to the other when you place the sole of your foot on the ball, without stopping or taking another step.',
      up: 'As you get better, try more toe-taps and more foundations: 4 toe-taps, then 4 foundations.',
    }],
    ['Moving', 'warm-up-toe-taps-moving', 'toe-taps-moving', {
      d: 'Do toe-taps while moving forwards and backwards.',
      s: ['Start doing toe-taps.',
        'Start to move backwards with the ball by gently pulling it back with the sole of your foot on every touch.',
        'Once you go 10 feet, change direction and move forward, gently pushing the ball forward on every touch.'],
      tip: 'Lean toward the direction you’re moving with the ball. It makes it easier and faster.',
      up: 'As you get better, try to go faster, and then try moving sideways.',
    }],
  ]),
  M('foundations-roll', 'warm', 'Foundations Roll', {
    d: 'Do a foundation into a roll across your body while moving forward.',
    s: ['Start with a foundation: touch the ball with the inside of your right foot, then the inside of your left foot.',
      'Roll the ball with your right foot across your body.',
      'Immediately do another foundation, starting with the inside of your left foot.',
      'Roll the ball with your left foot across your body.',
      'Repeat.'],
    tip: 'Do it to a rhythm: touch, touch, roll. Lean toward the direction you’re rolling the ball. It makes it easier and faster.',
    up: 'As you get better, try to go faster by taking smaller touches during the foundations.',
  }, [['Full move', 'warm-up-foundations-roll']]),
  M('walking-triangles', 'warm', 'Walking Triangles', {
    d: 'Do a triangle with both feet while moving forward.',
    s: ['Roll the ball out to the side of your right foot by rolling your foot over the ball.',
      'Touch the ball with the inside of your right foot, forward and toward your left foot.',
      'Now do it with your left foot. Roll the ball out to the side of your left foot by rolling your foot over the ball.',
      'Touch the ball with the inside of your left foot, forward and toward your right foot.'],
  }, [['Full move', 'warm-up-walking-triangles']]),
  M('warm-pull-back', 'warm', 'Sole Pull-Back', {}, [
    ['Easy', 'warm-up-sole-pull-back-easy', 'warm-pull-back-easy', {
      d: 'Pull the ball backwards with the sole of your foot, then forwards.',
      s: ['Place the sole of your foot on the ball.', 'Hopping backwards, pull the ball back with you two times.',
        'Change direction and push the ball forward once.', 'Repeat 5 times, then switch feet.'],
      tip: 'When you push the ball forward, try to use the sole of your foot too.',
      up: 'Try not to take your foot off the ball when you change direction. Then add a sole roll across your body.',
    }],
    ['Medium', 'warm-up-sole-pull-back-medium', 'warm-pull-back-medium', {
      d: 'Pull the ball backwards with the sole of your foot, then roll it across your body.',
      s: ['Place the sole of your foot on the ball.', 'Hopping backwards, pull the ball back with you two times.',
        'Roll the ball across your body with the sole of your foot.', 'Repeat the move with your other foot.'],
      tip: 'Don’t take your foot off the ball after pulling it back twice.',
      up: 'As you get better, try to go faster, especially the roll across your body.',
    }],
    ['Hard', 'warm-up-sole-pull-back-hard', 'warm-pull-back-hard', {
      d: 'Pull the ball backwards with your sole, roll it across your body with your right foot, then back with your left.',
      s: ['Place the sole of your foot on the ball.', 'Hopping backwards, pull the ball back with you two times.',
        'Roll the ball across your body with the sole of your right foot.',
        'Without stopping the ball, roll it straight back across your body with your left foot.'],
      tip: 'On the second roll across your body, try to whip the ball down with the sole of your foot.',
      up: 'As you get better, throw a fake shot before the second roll across your body.',
    }],
  ]),
  M('warm-pb-croqueta', 'warm', 'Sole Pull-Back + Croqueta', {
    d: 'Pull the ball backwards with the sole of your foot, then do a croqueta.',
    s: ['Place the sole of your foot on the ball.', 'Hopping backwards, pull the ball back with you two times.',
      'Roll the ball across your body with the sole of your foot.',
      'Do a jab step, then a croqueta, moving the ball from one foot to the other.'],
    tip: 'In the croqueta, keep your body over the ball so it moves sideways in a straight line from one foot to the other.',
    up: 'As you get better, try to go faster.',
  }, [['Full move', 'warm-up-sole-pull-back-croqueta']]),

  M('pull-push', 'skill', 'Sole Pull & Push', {
    d: 'Move the ball forwards and backwards with the sole of your foot.',
    s: ['Standing in place, put the sole of your foot on the ball.', 'Roll the ball forward with the sole of your foot.',
      'Without stopping the ball, roll it backwards with the sole of your foot.', 'Repeat.', 'Now do it with your other foot.'],
    tip: 'Keep your balance, and don’t put the foot that rolls the ball on the ground.',
    up: 'As you get better, try to go faster.',
  }, EMH('sole-pull-push')),
  M('roll-across', 'skill', 'Sole Roll Across Your Body', {
    d: 'Roll the ball across your body with your sole, stop it, then roll it back.',
    s: ['Start with the ball to the outside of your right foot.', 'Pull the ball straight across your body toward your left foot.',
      'Stop the ball with the inside of your left foot.', 'With your left foot, roll the ball back across your body to the inside of your right foot.'],
    pic: 'Draw a straight line across your body with the ball.',
    tip: 'Lean toward the direction you’re rolling the ball. It makes it easier and faster.',
    up: 'As you get better, try to go faster.',
  }, EMH('sole-roll-across')),
  M('roll-sideways', 'skill', 'Sole Roll Sideways', {
    d: 'Roll the ball sideways with the sole of your foot as you move sideways.',
    s: ['Start with the ball between your feet.', 'Moving sideways, roll the ball with you using the sole of your foot.',
      'After each roll, take a step, then roll the ball again.', 'Keep rolling the ball as you move sideways for 10 feet.', 'Repeat with your other foot.'],
    tip: 'Keep your hips facing sideways. When you roll the ball, roll your whole foot over it and step past it.',
    up: 'As you get better, try to go faster, and make sure your foot steps all the way over the ball after each roll.',
  }, EMH('sole-roll-sideways', l => l === 'Hard' ? 'roll-sideways-hard' : 'roll-sideways-easy', {
    Hard: { s: ['Start with the ball between your feet.', 'Moving sideways, roll the ball with you using the sole of your foot.',
      'Stop the ball with the inside of your left foot.', 'Roll the ball again with your right foot, moving sideways for 10 feet.', 'Repeat with your other foot.'] },
  })),
  M('pulls-backwards', 'skill', 'Sole Pulls Backwards', {
    d: 'Pull the ball backwards with you while you move backwards.',
  }, [
    ['Medium', 'sole-pulls-backwards-medium', 'pulls-backwards-medium', {
      s: ['Start with the ball in front of your foot.', 'Hopping backwards, pull the ball back with every step or hop.',
        'Without taking your foot off the ball, hop backwards for 10 feet.', 'Repeat with your other foot.'],
      tip: 'Pull the ball back with you on every hop.',
      up: 'As you get better, try to go faster.',
    }],
    ['Hard', 'sole-pulls-backwards-hard-1', 'pulls-backwards-hard', {
      me: '1st-person-sole-rolls-hard', side: 'sole-pulls-backwards-hard-2',
      s: ['Start with the ball in front of your foot.', 'Hopping backwards, push the ball forward, then pull it back, on every step or hop.',
        'Without taking your foot off the ball, keep doing this for 10 feet as you hop backwards.', 'Repeat with your other foot.'],
      tip: 'Push and pull the ball with the sole of your foot on every hop.',
      up: 'As you get better, try to go faster.',
    }],
  ]),
  M('sole-circles', 'skill', 'Sole Circles', {
    d: 'Hop in a full circle, pulling the ball with you.',
    s: ['Start with the ball in front of your foot.', 'As you hop, move the ball with you.',
      'Moving in a circle, try to complete a full circle while pulling the ball with you.', 'Repeat with your other foot.'],
    tip: 'Pull the ball with you on every hop.',
    up: 'As you get better, try to go faster. Once you’re really good, push the ball forward and then back on every hop.',
  }, [['Full move', 'sole-circles']]),
  M('hop-turn', 'skill', 'Sole-Turn / Cruyff', {
    d: 'Do a turn, or Cruyff, with the sole of your foot.',
    s: ['Start with the ball to the outside of your foot.',
      'Take a touch sideways, then pull the ball back behind your standing leg (a Cruyff) to change direction.',
      'Take a touch the other way with your other foot.',
      'Pull the ball back behind your standing leg to change direction again.', 'Repeat 10 times, or for 1 minute.'],
    tip: 'Hop on your standing leg when you turn with the ball.',
    up: 'Once you’re comfortable with the move, do a fake shot before the turn.',
  }, [['Medium', 'sole-hop-turn-medium']]),
  M('stop-go', 'skill', 'Sole Hesitation', {
    d: 'Stop and start with the ball using the sole of your foot.',
    s: ['Start with the ball in front of your foot.', 'Moving forward, pull the ball back with the sole of your foot.',
      'Without taking your foot off the ball, push it forward with the sole of your foot.', 'Repeat with every step for 10 feet.', 'Repeat with your other foot.'],
    tip: 'Hop on your standing leg when you do the stop and go.',
    up: 'Do a fake pass or shot before the hesitation.',
  }, [['Full move', 'sole-stop-go-hesi']]),
  M('triangles', 'skill', 'Triangles', {
    d: 'Move the ball in a triangle while standing in place.',
    s: ['Start with the ball in front of your foot.', 'Put the sole of your foot on the ball and pull it back toward you.',
      'Push the ball across your body with the inside of your foot to your other foot.',
      'Touch the ball forward with the inside of your other foot.', 'Repeat 10 times, or for 1 minute, then switch feet.'],
    pic: 'Draw a triangle with the ball.',
    up: 'As you get better, try to go faster.',
  }, EMH('triangles', l => l === 'Hard' ? 'triangles-hard' : 'triangles-easy', {
    Easy: { tip: 'Keep the ball moving between your feet in steps 3 and 4.' },
    Medium: { tip: 'Hop on your standing leg in steps 2 and 3.' },
    Hard: {
      d: 'Roll the ball across, then push it back, with both feet.',
      s: ['Start with the ball in front of your right foot.', 'Put the sole of your right foot on the ball and roll it away from you.',
        'Push the ball back across your body with the inside of your right foot to your left foot.',
        'With the sole of your left foot, roll the ball away from you.',
        'Push the ball back across your body with the inside of your left foot to your right foot.',
        'Repeat 10 times with each foot (20 times in all).'],
      pic: '', tip: 'Hop on your standing leg in steps 2 and 3, and in steps 4 and 5.',
      up: 'As you get better, try to go faster, and try it moving forward.',
    },
  })),
  M('pull-back', 'skill', 'Pull-Back', {
    d: 'Pull the ball back toward your other foot, then touch it away with the inside of that foot.',
    s: ['Start with the ball to the outside of your right foot.', 'Pull the ball back toward your left foot.',
      'Touch the ball away from your body with the inside of your left foot.'],
    pic: 'Draw the letter V with the motion.',
    tip: 'Pull the ball backward, not across, then take your touch out the other way.',
    up: 'As you get better, hop backward at the same time as you pull the ball back.',
  }, EMH('pull-back'), { fp: '1st-person-pull-back' }),
  M('behind-leg', 'skill', 'Behind the Leg', {
    d: 'Pull the ball back behind your standing leg, then touch it across. Draw a V.',
    s: ['Start with the ball to the outside of your right foot.', 'Pull the ball back, behind your standing leg.',
      'Touch it across and away from you, drawing a V with the motion.'],
    pic: 'Draw the letter V with the motion.',
    tip: 'When you hop on your standing leg, try hopping forward as you pull the ball back.',
    up: 'As you get better, hop on your standing leg when you pull the ball back.',
  }, EMH('pull-back-behind-leg'), { fp: '1st-person-pull-back-behind-the-leg' }),
  M('v-pull', 'skill', 'V-Pull Back', {
    d: 'Pull it back with your other foot, then push it away with that same foot.',
    s: ['Start with the ball to the outside of your right foot.', 'Pull the ball back toward you with your left foot.',
      'Touch the ball away from your body with the inside of that same left foot.'],
    pic: 'Draw the letter V with the motion.',
    tip: 'Fake a shot as you go to pull the ball back to throw the defender off.',
    up: 'As you get better, hop forward at the same time as you pull the ball back.',
  }, EMH('v-pull-back'), { fp: '1st-person-v-pull' }),
  M('croqueta', 'skill', 'Croqueta', {
    d: 'Hop to the side and slide the ball from one foot to the other.',
    s: ['Start with the ball between your feet.', 'Hop to the side while you touch the ball with the inside of your right foot.',
      'Touch the ball away from your body with the inside of your left foot.'],
    pic: 'Hop out to the side in a straight line, not forward.',
    tip: 'Keep your body over the ball and think about tapping your feet together, so you stay in a straight sideways line.',
    up: 'As you get better, add a jab step.',
  }, EMH('croqueta')),

  M('combo-pb-vp', 'combo', 'Pull-Back + V-Pull', {
    d: 'A Pull-Back with your left, then a V-Pull with your right, in one smooth flow.',
    s: ['Start with the ball to the outside of your right foot.', 'Pull the ball back toward your left foot.',
      'Touch the ball away from your body with the inside of your left foot.', 'Stop the ball with the sole of your right foot.',
      'Pull the ball back toward you with your right foot.', 'Touch the ball away from your body with the inside of your right foot.'],
    pic: 'You’re drawing a V one way, then tracing it back the other way. Two V’s.',
    tip: 'Make sure your foot rolls all the way over the ball, and take a step before you roll it again.',
    up: 'As you get better, try to go faster.',
  }, EMH('combo-pull-back-v-pull'), { fp: '1st-person-combo-pull-back-v-pull' }),
  M('combo-pb-bl-pb', 'combo', 'Behind the Leg + Pull-Back', {
    d: 'Pull the ball behind your leg, then do a pull-back.',
    s: ['Start with the ball to the outside of your right foot.', 'Pull the ball back with the sole of your right foot, behind your standing leg.',
      'With the inside of your right foot, push the ball back across your body behind your standing leg.',
      'Without stopping the ball, catch it with the sole of your foot and pull it back toward you.',
      'Repeat 10 times, then do it with your other foot.'],
    pic: 'You’re drawing a V behind your leg one way, then pulling it back across the V.',
    tip: 'Turn your hips to face where the ball is going after the behind-the-leg move. Hop back as you pull the ball back with your sole.',
    up: 'As you get better, try to go faster, and do a fake before both moves.',
  }, [['Hard', 'combo-pull-back-behind-leg-pull-back']]),
  M('combo-pb-riv', 'combo', 'Pull-Back + Rivelino', {
    d: 'Pull the ball back, then act like you’re going the other way with a Rivelino.',
    s: ['Start with the ball to the outside of your right foot.', 'With the sole of your right foot, pull the ball back toward your left foot.',
      'Stop the ball with the inside of your left foot.', 'Step over the ball with your right leg, like you’re going that way.',
      'Touch the ball the other way with the outside of your right foot.', 'Repeat 10 times, then switch feet.'],
    tip: 'Really lean the other way after the pull-back, so the defender thinks you’re going that way during the Rivelino (outside step-over).',
    up: 'As you get better, try to go faster.',
  }, [['Hard', 'combo-pull-back-rivelino']]),
  M('combo-4', 'combo', 'Pull-Back + V-Pull + Behind the Leg + Pull-Back', {
    d: 'Do 4 moves, one after another.',
    s: ['Start with the ball to the outside of your right foot.', 'Do a pull-back with your right foot.',
      'Do a V-pull back with your right foot.', 'Do a behind-the-leg pull-back with your right foot.',
      'Without stopping the ball, do a pull-back with your left foot.'],
    tip: 'Make sure you can do each move on its own, every time, before you try to put them together.',
    up: 'First put two moves together (pull-back + V-pull), then three, and so on.',
  }, [['Hard', 'combo-pull-back-v-pull-behind-leg-pull-back']]),
  M('combo-vdrag', 'combo', 'V-Drag + Pull-Back', {
    d: 'A V-drag into a pull-back.',
    s: ['Start with the ball between your feet.', 'With the inside of your right foot, push the ball away from you at a 45-degree angle.',
      'Do a V-pull back across your body with your right foot.', 'Do a pull-back with your right foot.',
      'Repeat 10 times, then do it with your other foot.'],
    tip: 'When you pull the ball back toward you, hop forward at the same time.',
    up: 'Once you’re comfortable, throw in a fake shot or pass before you pull the ball back.',
  }, [['Hard', 'combo-v-drag-pull-back']]),
];

export const MOVE = Object.fromEntries(MOVES.map(m => [m.id, m]));

const w = (items, secs) => items.map(([id, v]) => ({ id, v, secs }));

// 4-week plan: do each week 3 times, then move up.
export const PLAN = [
  { n: 1, title: 'First touches', blurb: 'Warm-ups, rolls and triangles. Get comfortable on the ball.',
    items: w([['toe-taps', 0], ['pull-back', 0], ['toe-taps', 1], ['v-pull', 0], ['pull-push', 0], ['roll-across', 0], ['roll-sideways', 0], ['sole-circles', 0], ['triangles', 0], ['warm-pull-back', 0]], 60) },
  { n: 2, title: 'Sole control', blurb: 'Soft touches with the sole, moving in every direction.',
    items: w([['toe-taps', 1], ['foundations-roll', 0], ['pull-push', 1], ['roll-sideways', 0], ['roll-across', 1], ['pulls-backwards', 0], ['sole-circles', 0], ['stop-go', 0], ['warm-pull-back', 1], ['warm-pb-croqueta', 0]], 60) },
  { n: 3, title: 'Pull-backs and turns', blurb: 'The moves that get you out of trouble.',
    items: w([['toe-taps', 0], ['warm-pull-back', 0], ['pull-back', 0], ['v-pull', 0], ['behind-leg', 0], ['croqueta', 0], ['hop-turn', 0], ['pull-back', 1], ['v-pull', 1], ['croqueta', 1]], 60) },
  { n: 4, title: 'Put it together', blurb: 'Medium-level moves and your first combos.',
    items: w([['toe-taps', 0], ['pull-back', 1], ['v-pull', 1], ['croqueta', 1], ['behind-leg', 1], ['roll-across', 1], ['hop-turn', 0], ['combo-pb-vp', 0], ['combo-pb-vp', 1], ['combo-pb-bl-pb', 0]], 60) },
];
export const PLAN_TIMES = 3;   // sessions per week before moving up

// Skill of the week: Coach's list, one move per week (Monday to Sunday), starting the week of Dec 7, 2026.
// Change the list to change the picks. It starts over at the top after the last one.
export const SKILL_WEEKS_START = '2026-12-07';
export const SKILL_WEEKS = [['v-pull', 0], ['croqueta', 0], ['pull-back', 1], ['behind-leg', 0], ['hop-turn', 0], ['roll-across', 1], ['stop-go', 0], ['combo-pb-vp', 0]];
export const SKILL_WEEK_GOAL = 3;   // times to practice it each week

// Coach playlists
export const FAVS = [
  { id: 'first-touches', name: 'First Touches', level: 'Easy', blurb: 'Eight easy sole moves, 45 seconds each. Great for the youngest players.',
    items: w([['pull-push', 0], ['sole-circles', 0], ['warm-pull-back', 0], ['roll-sideways', 0], ['pull-back', 0], ['croqueta', 0], ['roll-across', 0], ['triangles', 0]], 45) },
  { id: 'starter', name: '10-Minute Starter', level: 'Easy', blurb: 'Warm-ups, sole work and pull-backs, 45 seconds each. The best place to start.',
    items: w([['toe-taps', 0], ['toe-taps', 1], ['warm-pull-back', 0], ['pull-push', 1], ['roll-across', 1], ['roll-sideways', 0], ['sole-circles', 0], ['pulls-backwards', 0], ['pull-back', 0], ['v-pull', 0]], 45) },
  { id: 'medium', name: 'Medium', level: 'Medium', blurb: 'Sole work into pull-backs and a first combo, one minute each.',
    items: w([['foundations-roll', 0], ['pull-push', 2], ['roll-across', 1], ['warm-pull-back', 1], ['roll-sideways', 1], ['pull-back', 1], ['v-pull', 1], ['combo-pb-vp', 0], ['behind-leg', 1]], 60) },
  { id: 'advanced', name: 'Advanced', level: 'Medium', blurb: 'Hard sole work, turns and pull-backs, one minute each. For players ready for a challenge.',
    items: w([['warm-pull-back', 2], ['warm-pb-croqueta', 0], ['roll-across', 2], ['stop-go', 0], ['roll-sideways', 1], ['hop-turn', 0], ['pull-back', 2], ['v-pull', 2], ['combo-pb-vp', 1], ['behind-leg', 1]], 60) },
  { id: 'hard', name: 'Hard', level: 'Hard', blurb: 'Hard pull-backs, combos and sole work, one minute each.',
    items: w([['pull-back', 2], ['v-pull', 2], ['combo-pb-vp', 1], ['behind-leg', 2], ['combo-pb-bl-pb', 0], ['pulls-backwards', 1], ['roll-across', 2], ['walking-triangles', 0], ['warm-pull-back', 2], ['croqueta', 2]], 60) },
  { id: 'master', name: 'Master', level: 'Hard', blurb: 'The hardest pull-backs, turns and every combo, one minute each.',
    items: w([['pull-back', 2], ['v-pull', 2], ['combo-pb-vp', 2], ['behind-leg', 2], ['combo-pb-bl-pb', 0], ['combo-vdrag', 0], ['hop-turn', 0], ['combo-pb-riv', 0], ['roll-sideways', 2], ['pulls-backwards', 1], ['combo-4', 0]], 60) },
];

// Badges a player can earn
export const BADGES = [
  { id: 'first', icon: 'ball', name: 'First session', test: s => s.sessions >= 1 },
  { id: 's5', icon: 'flame', name: '5 sessions', test: s => s.sessions >= 5 },
  { id: 's25', icon: 'trophy', name: '25 sessions', test: s => s.sessions >= 25 },
  { id: 'streak3', icon: 'calendar', name: '3-day streak', test: s => s.best >= 3 },
  { id: 'streak7', icon: 'star', name: '7-day streak', test: s => s.best >= 7 },
  { id: 'min60', icon: 'watch', name: '60 minutes on the ball', test: s => s.secs >= 3600 },
  { id: 'week1', icon: 'flag', name: 'Finished week 1', test: (s, p) => (p.weeks.w1 || 0) >= PLAN_TIMES },
  { id: 'plan', icon: 'award', name: 'Finished the 4-week plan', test: (s, p) => (p.weeks.w4 || 0) >= PLAN_TIMES },
  { id: 'combo', icon: 'link', name: 'First combo', test: (s, p) => Object.keys(p.moves).some(k => k.startsWith('combo-')) },
];
