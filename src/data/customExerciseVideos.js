// Form Guide videos for the exercises coaches and clients typed in themselves
// (public.custom_exercises). They live here, not on the row: a client may not
// read their coach's custom rows (RLS), but must still see the video for one
// in their plan. Looked up by name, so the same name typed by someone else
// finds it too. findExerciseGuideMatch (utils/videoUtils.js) tries these last,
// after every match in the real library.
//
// Names are compared with exerciseNameKey, so case, spacing, hyphens,
// brackets and plurals don't need their own entry.

// Another name for a move the library already has: [typed name, library name].
export const LIBRARY_ALIASES = [
  ['Australian pull up', 'Inverted Row'],
  ['Chest supported bentover row(db)', 'Chest-Supported Dumbbell Row'],
  ['Clean n press(kettle style)', 'Single-Arm Clean and Press (Kettlebell)'],
  ['One arm clean n press', 'Single-Arm Clean and Press (Dumbbell)'],
  ['Crawl on floor', 'Bear Crawl'],
  ['Incline dumbbell press(Machine)', 'Incline Chest Press (Machine)'],
  ['Incline smith machine chest press', 'Incline Smith Press'],
  ['Interval running', 'Sprint Intervals'],
  ['Interval training', 'Sprint Intervals'],
  ['Knee push', 'Knee Push-ups'],
  ['Leg press(single leg)', 'Single Leg Press'],
  ['Long jump', 'Broad Jump'],
  ['Plank taps', 'Shoulder Taps'],
  ['Planky taps', 'Shoulder Taps'],
  ['Prowler sledge', 'Sled Push'],
  ['Side Lying Hip Abduction', 'Side-Lying Leg Raise'],
  ['Single arm cable row', 'One Arm Cable Row'],
  ['Single arm triceps (cable)', 'Single-Arm Triceps Pushdown'],
  ['Squat jumps', 'Jump Squat'],
  ['Squat press', 'Squat to Press'],
  ['Straight arm pull down(cable)', 'Straight-Arm Pulldown (Bar)'],
];

// Moves the library doesn't have: [typed name, YouTube id, main muscle].
export const CUSTOM_VIDEOS = [
  ['1 Arm Half Kneeling Pull Down', 'ewYi-0-ndvc', 'Back'],
  ['Ball slam crawl', 'AEMNBCeyLgQ', 'Core'],
  ['Beast to crab', 's0K_McUc62M', 'Core'],
  ['Bent over lateral raise(dumbbells)', 'ghz3osiCxkU', 'Shoulders'],
  ['Box jump squats', 'cUP0GEOXzLg', 'Quads'],
  ['Bulgarian jump squats', '7XjLqvYSyzY', 'Glutes'],
  ['Cable squat', 'eOO9-XfpJMQ', 'Quads'],
  ['Chest supported Concentrated biceps curls', 'ajfOSbSkvNk', 'Biceps'],
  ['Chest supported row', 'bzqBCcrI4EY', 'Back'],
  ['Decline flys', 'tDroqQf6FlU', 'Chest'],
  ['Dragon flag hold', 'nf8JtIH6b6g', 'Core'],
  ['Dumbbell y raise', 'XAmYaDf-EHI', 'Shoulders'],
  ['Frog jumps', 'wF3X9vtbGvM', 'Quads'],
  ['Glute leg rotation', 'fqpgin9wXzc', 'Glutes'],
  ['Hurdle jump', 'Hip7q9iTsTg', 'Quads'],
  ['Incline dumbbell kickback', 'UFlR07-N4kQ', 'Triceps'],
  ['Laying Russian twist ball assisted', 'SxAUxHQlv20', 'Core'],
  ['Leg press(Smith machine)', 'xs0kSGb58DY', 'Quads'],
  ['Low to high dumbbell fly', 'HYVqvhoAjGA', 'Chest'],
  ['Overhead Halo', 'hGP_n2y-r84', 'Shoulders'],
  ['Prone behind the neck press(Stick)', 'jL69-sRuT88', 'Shoulders'],
  ['Push up hold', '8JC7gOyW_Tk', 'Chest'],
  ['Side hops + squats', 'RSN2SJiNwiE', 'Quads'],
  ['Side to side push up', 'wJCaZvGbdFI', 'Chest'],
  ['Side to side squats', '3w_FMHLPeSY', 'Quads'],
  ['Single arm triceps', 'lUKXtm-i21U', 'Triceps'],
  ['Single arm triceps(dumbbells)', 'lUKXtm-i21U', 'Triceps'],
  ['Single leg extension', 'IJpw8w0p8Ck', 'Quads'],
  ['Squats Narrow( smith machine)', 'Eh9PasLWACk', 'Quads'],
  ['Standing Chest Press', 'u74FbPhR8iE', 'Chest'],
  ['Standing hip abduction', 'Ohj-Knr8hvc', 'Glutes'],
  ['Standing hip abductiob', 'Ohj-Knr8hvc', 'Glutes'], // spelled this way on the row
  ['standing kick backs', 'HypzhX00s6E', 'Glutes'],
  ['Toe touch', 'VuW-yeUYhec', 'Hamstrings'],
  ['Walking lunges(Barbell)', 'bdbJ_aRjw-4', 'Quads'],
  ['Wall push up', 'dhjjqFfUVlg', 'Chest'],
];
