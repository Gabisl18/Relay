// The voices a user can choose for Relay. The sound is made on the user's own device by Phonon (Apache-2.0):
// https://huggingface.co/gradium/phonon-voices. The website, the server and the phone app (HumanVoice.kt) use this list.

/** Fixed versions, so a change by the makers can't change Relay's voice. */
export const MODEL = "https://huggingface.co/gradium/phonon-31m-en/resolve/a924866d9e6e2ad91fc3c797d3ef28587f021026";
export const VOICE_FILES = "https://huggingface.co/gradium/phonon-voices/resolve/6eb682034a8b7ddf8b0cc14664975b93f1bcb403";

/** twilio is the closest voice for calls through Twilio, which can't use Phonon. */
type Voice = { name: string; woman: boolean; file: string; sample: string; twilio: string };
const voice = (name: string, woman: boolean, place: number, file: string, twilio: string): Voice => ({
  name, woman, file, twilio, sample: `samples/31m/en/en-us/${woman ? "female" : "male"}/${place}_${name.toLowerCase()}_${file}/question_01.ogg`,
});

export const VOICES: Voice[] = [
  voice("Zoey", true, 1, "NbpkqMVS3CJeq2j8", "Kore"),
  voice("Juniper", true, 2, "NIWIOv5vTi5eRMj8", "Aoede"),
  voice("Everly", true, 3, "vjFyp2BcCyTlUmYb", "Leda"),
  voice("Harper", true, 4, "4SZHfMpw-p46Ywgs", "Zephyr"),
  voice("Hadley", true, 5, "bXwrkHhURL1VFJdG", "Kore"),
  voice("Delia", true, 6, "nGzMHMPAWGaJFHOo", "Aoede"),
  voice("Easton", false, 1, "LMDIYE0Oa377Qh6Z", "Puck"),
  voice("Micah", false, 2, "40QrMVgAxFiUnP9f", "Charon"),
  voice("Trevor", false, 3, "0zLApsZfVLLNaEGl", "Fenrir"),
  voice("Russell", false, 4, "_6Aslh2DxfmnRLmP", "Orus"),
  voice("Preston", false, 5, "qIxlZ7Ei8KvWlyQH", "Puck"),
  voice("Miles", false, 6, "d9XCyhjo4JhkHF1d", "Charon"),
];

export const findVoice = (name: unknown) => VOICES.find((item) => item.name === name);
