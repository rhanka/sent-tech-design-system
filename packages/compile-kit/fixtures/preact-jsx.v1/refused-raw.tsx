import { h } from "preact";

export default function Island() {
  return <div dangerouslySetInnerHTML={{ __html: "hi" }} />;
}
