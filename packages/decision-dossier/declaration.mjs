export const declarationName = 'pages-decision-v1'
export const declarationLimit = 32 * 1024

export const hasHiddenCharacters = text => /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff\u{e0000}-\u{e007f}]/u
  .test(text.replace(/\r\n?/g, '\n'))

export function decisionDeclaration({ ref, round, questions }) {
  return {
    schema: declarationName, ref, round,
    questions: questions.map(({ id, question, recommendedOptionId, askAgain, options }) => ({
      id, text: question, recommended: recommendedOptionId,
      ...(askAgain === undefined ? {} : { askAgain }),
      options: options.map(({ id, label, consequence }) => ({ id, label, consequence })),
    })),
  }
}

export function declarationMeta(document) {
  const content = Buffer.from(JSON.stringify(decisionDeclaration(document))).toString('base64url')
  return `<meta name="${declarationName}" content="${content}">\n`
}
