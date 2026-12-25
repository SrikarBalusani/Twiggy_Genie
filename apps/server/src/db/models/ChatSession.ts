import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const ChatMessageSchema = new Schema(
  {
    role: { type: String, required: true, enum: ['user', 'assistant'] },
    content: { type: String, required: true },
    tool_calls: {
      type: [
        new Schema(
          {
            name: { type: String, required: true },
            summary: { type: String, required: true },
            status: { type: String, enum: ['ok', 'error'], required: true },
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    created_at: { type: Date, required: true, default: () => new Date() },
  },
  { _id: false },
);

const ChatSessionSchema = new Schema(
  {
    session_id: { type: String, required: true, unique: true, index: true },
    user_id: { type: String, required: true, index: true },
    messages: { type: [ChatMessageSchema], default: [] },
    pending_confirmation: {
      type: new Schema(
        {
          confirmation_id: { type: String, required: true },
          cart_version: { type: Number, required: true },
          total: { type: Number, required: true },
          requires_high_value_confirmation: { type: Boolean, required: true },
          high_value_prompted: { type: Boolean, required: true, default: false },
          shown_at: { type: Date, required: true },
        },
        { _id: false },
      ),
      default: null,
    },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  },
);

export type ChatSessionDoc = InferSchemaType<typeof ChatSessionSchema>;
export const ChatSessionModel = mongoose.model('ChatSession', ChatSessionSchema);
