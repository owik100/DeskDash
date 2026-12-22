import Svg, { Circle, Path } from 'react-native-svg';

/** A tomato is a tomato in every theme: its own flat colors, seen on light and dark cards. */
const RED = '#dc5440';
const GREEN = '#4f9d5d';
const FACE = '#43130d';
/** Below this size the face would be a smudge. */
const FACE_FROM = 18;

/** DeskDash's own tomato for the pomodoro: awake while there is work, eyes closed (`resting`) in a break. */
export function Tomato({ size, resting = false }: { size: number; resting?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path d="M12 6.6C17.4 4.6 22 7.9 22 13.3C22 18.6 17.5 22 12 22S2 18.6 2 13.3C2 7.9 6.6 4.6 12 6.6Z" fill={RED} />
      <Path
        d="M12 2.4L13.1 5.1L17.6 4.7L14.8 7.2L16 10.2L12 8.4L8 10.2L9.2 7.2L6.4 4.7L10.9 5.1Z"
        fill={GREEN}
        stroke={GREEN}
        strokeWidth={1}
        strokeLinejoin="round"
      />
      {size >= FACE_FROM && (
        <>
          {resting ? (
            <Path d="M7 14Q8.5 15.4 10 14M14 14Q15.5 15.4 17 14" fill="none" stroke={FACE} strokeWidth={1.3} strokeLinecap="round" />
          ) : (
            <>
              <Circle cx={8.5} cy={14} r={1.3} fill={FACE} />
              <Circle cx={15.5} cy={14} r={1.3} fill={FACE} />
            </>
          )}
          <Path d="M9.8 17Q12 19 14.2 17" fill="none" stroke={FACE} strokeWidth={1.3} strokeLinecap="round" />
        </>
      )}
    </Svg>
  );
}
