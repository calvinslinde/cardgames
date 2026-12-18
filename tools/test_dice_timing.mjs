// node tools/test_dice_timing.mjs: the order of events while a die is thrown (js/dice_timing.js).
// The real face must be locked in after the last shuffle and before the die comes to rest, so the number a die lands on is the number it keeps.
import { ROLL_MS, STAGGER_MS, SHUFFLE_GAPS, LOCK_AT, THOCK_AT, shuffleTimes } from '../js/dice_timing.js';
import { check, done } from './lib_test.mjs';

const times = shuffleTimes();
check('there are several shuffles of the face', times.length >= 4, times);
check('every shuffle happens before the real face is locked in', times.every((t) => t < LOCK_AT), { times, LOCK_AT });
check('the real face is locked in before the die comes to rest', LOCK_AT < ROLL_MS - 100, { LOCK_AT, ROLL_MS });
check('the shuffles slow down (each pause is longer than the one before)', SHUFFLE_GAPS.every((g, i) => i === 0 || g > SHUFFLE_GAPS[i - 1]), SHUFFLE_GAPS);
check('the shuffles are in time order', times.every((t, i) => i === 0 || t > times[i - 1]), times);
check('the landing sound comes before the real face', THOCK_AT < LOCK_AT);
check('each die leaves the hand a little after the one before', STAGGER_MS > 0 && STAGGER_MS * 4 < ROLL_MS);
done('dice timing');
