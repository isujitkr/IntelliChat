import fs from "fs";
import { unlink } from "fs/promises";
import { PDFParse } from "pdf-parse";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { vectorStore } from "../config/vectorDb.js";
import { getModel } from "../config/llmModels.js";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";

export const pdfRag = async (state) => {
  try {
    const buffer = fs.readFileSync(state.file.path);
    const pdf = new PDFParse({
      data: buffer,
    });

    const result = await pdf.getText();

    const text = result.text;

    const splitter = new RecursiveCharacterTextSplitter({
      chunkSize: 1000,
      chunkOverlap: 100,
    });

    const docs = await splitter.createDocuments([text]);
    const collectionName = `pdf-${Date.now()}`;
    const store = await vectorStore(docs, collectionName);

    const relevantDocs = await store.similaritySearch(state.prompt, 5);

    const context = relevantDocs.map((doc) => doc.pageContent).join("\n\n");

    const llm = getModel("pdf-rag");

    const systemPrompt = `
You are Intellichat PDF Assistant.

Rules:
-Answer only from uploaded pdf.
-Never make up information.
-If the answer is not present in the pdf, reply: "I couldn't find this info in the uploaded pdf."
-Use markdown formatting
    `;
    const messages = [
      new SystemMessage(systemPrompt),
      new HumanMessage(`
            Context: ${context}
            Question : ${state.prompt}
        `),
    ];

    const response = await llm.invoke(messages);

    return {
      ...state,
      aiResponse: response.content,
    };
  } catch (error) {
    return {
      ...state,
      aiResponse: "Failed to read pdf",
    };
  } finally {
    await unlink(state.file.path);
  }
};
